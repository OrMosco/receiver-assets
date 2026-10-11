import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DaysLeftBadge } from "@/components/days-left-badge";
import { getRepository, readRequestData } from "@/lib/data";
import type { PropertyDetail } from "@/lib/data/repository";
import {
  formatDate,
  formatDateTime,
  formatShekel,
  formatShekelPerSqm,
  formatSqm,
  mailtoHref,
  safeHttpUrl,
} from "@/lib/format";
import { areaPlaceLabel, daysLeftLabel, propertyStatusLabel, propertyTypeLabel } from "@/lib/labels";
import { isUuid } from "@/lib/validate";

export async function generateMetadata(props: PageProps<"/properties/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  if (!isUuid(id)) return { title: "הנכס לא נמצא" };
  const property = await readRequestData(() => getRepository().getActiveProperty(id));
  if (!property) return { title: "הנכס לא נמצא" };
  return { title: property.name ?? property.address };
}

export default function PropertyPage(props: PageProps<"/properties/[id]">) {
  return (
    <Suspense fallback={<DetailFallback />}>
      <PropertyDetailView params={props.params} />
    </Suspense>
  );
}

async function PropertyDetailView({ params }: { params: PageProps<"/properties/[id]">["params"] }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const property = await readRequestData(() => getRepository().getActiveProperty(id));
  if (!property) notFound();
  return <PropertyArticle property={property} />;
}

function PropertyArticle({ property }: { property: PropertyDetail }) {
  const title = property.name ?? property.address;
  const place = areaPlaceLabel(property.area, property.city);
  const eyebrow = [
    propertyTypeLabel(property.property_type),
    property.size_sqm ? formatSqm(property.size_sqm) : null,
    place,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  const documentUrl = safeHttpUrl(property.document_url);
  const mailto = mailtoHref(property.lawyer_email, `פנייה לגבי ${title}`);

  const priceRows = [
    property.min_price !== null
      ? { label: "מחיר מינימום", value: formatShekel(property.min_price) }
      : null,
    property.recommended_bid !== null
      ? { label: "הצעה מומלצת", value: formatShekel(property.recommended_bid) }
      : null,
    property.avg_price_per_sqm !== null
      ? { label: "מחיר ממוצע למ״ר", value: formatShekelPerSqm(property.avg_price_per_sqm) }
      : null,
  ].filter((row): row is Fact => Boolean(row));

  const saleRows: Fact[] = [
    {
      label: "מועד המכרז",
      value: property.auction_at ? formatDateTime(property.auction_at) : "טרם נקבע מועד",
    },
    { label: "עיר", value: property.city },
    ...(property.area?.neighborhood
      ? [{ label: "שכונה", value: property.area.neighborhood }]
      : []),
    { label: "כתובת", value: property.address },
    { label: "סטטוס", value: propertyStatusLabel(property.status) },
  ];

  const contactRows: Fact[] = [
    { label: "משרד", value: property.law_firm },
    ...(property.receiver ? [{ label: "עורך דין", value: property.receiver.name }] : []),
    ...(property.receiver?.phone ? [{ label: "טלפון", value: property.receiver.phone }] : []),
    { label: "אימייל", value: property.lawyer_email },
  ];

  return (
    <article>
      <Link href="/" className="text-sm font-medium text-pine">
        חזרה לרשימה
      </Link>
      <p className="mt-4 text-sm text-muted">{eyebrow}</p>
      <h1 className="mt-1 font-serif text-3xl leading-tight text-ink">{title}</h1>
      <p className="mt-2 text-sm leading-6 text-muted">{property.address}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <DaysLeftBadge days={property.days_left} />
        <span className="rounded-full border border-line bg-card px-2.5 py-1 text-xs font-medium">
          {propertyStatusLabel(property.status)}
        </span>
      </div>
      {property.min_price !== null ? (
        <p className="mt-4 font-serif text-2xl text-ink">{formatShekel(property.min_price)}</p>
      ) : (
        <p className="mt-4 text-sm text-muted">לא פורסם מחיר מינימום</p>
      )}
      <p className="text-xs text-muted">מחיר מינימום למכרז</p>

      <div className="mt-5 space-y-2">
        {mailto ? (
          <a
            href={mailto}
            className="inline-flex h-12 w-full items-center justify-center rounded-lg bg-pine text-base font-medium text-white"
          >
            פנייה לעורך הדין
          </a>
        ) : null}
        {documentUrl ? (
          <a
            href={documentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-12 w-full items-center justify-center rounded-lg border border-pine bg-card text-base font-medium text-pine"
          >
            מסמך המכרז
          </a>
        ) : (
          <p className="text-sm text-muted">לא צורף מסמך מכרז</p>
        )}
      </div>

      <FactList title="המכרז" rows={saleRows} />
      {priceRows.length > 0 ? <FactList title="מחירים" rows={priceRows} /> : null}
      <p className="mt-2 text-xs leading-5 text-muted">
        הסכומים כפי שפורסמו במכרז, ואינם שומת שמאי.
      </p>
      {property.market_comparison ? (
        <section className="mt-6">
          <h2 className="font-serif text-lg">השוואה לשוק</h2>
          <blockquote className="mt-3 rounded-xl border border-line bg-card px-4 py-3 text-sm leading-6">
            {property.market_comparison}
          </blockquote>
        </section>
      ) : null}
      <FactList title="יצירת קשר" rows={contactRows} />
      <p className="mt-6 text-xs leading-5 text-muted">
        נסרק ב-{formatDate(property.scanned_at)}. בתוקף עד {formatDate(property.expires_at)}.{" "}
        {daysLeftLabel(property.days_left)}.
      </p>
    </article>
  );
}

type Fact = { label: string; value: string };

function FactList({ title, rows }: { title: string; rows: Fact[] }) {
  return (
    <section className="mt-6">
      <h2 className="font-serif text-lg">{title}</h2>
      <dl className="mt-3 grid gap-px overflow-hidden rounded-xl border border-line bg-line">
        {rows.map((row) => (
          <div key={row.label} className="bg-card px-4 py-3">
            <dt className="text-xs text-muted">{row.label}</dt>
            <dd
              className="mt-1 text-base break-words"
              dir={row.label === "אימייל" || row.label === "טלפון" ? "ltr" : undefined}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function DetailFallback() {
  return (
    <div aria-busy="true">
      <p className="sr-only">טוענים את פרטי המכרז</p>
      <div className="h-4 w-24 animate-pulse rounded bg-line" />
      <div className="mt-4 h-8 w-4/5 animate-pulse rounded bg-line" />
      <div className="mt-3 h-24 animate-pulse rounded-xl bg-line" />
    </div>
  );
}
