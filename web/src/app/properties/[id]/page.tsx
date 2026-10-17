import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuctionCountdownBadge } from "@/components/days-left-badge";
import { BuildingIcon, FileIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { PropertyMedia } from "@/components/property-media";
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
  telHref,
} from "@/lib/format";
import { areaPlaceLabel, auctionCountdownLabel, daysLeftLabel, propertyStatusLabel, propertyTypeLabel } from "@/lib/labels";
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
  const documentUrl = safeHttpUrl(property.document_url);
  const mailto = mailtoHref(property.lawyer_email, `פנייה לגבי ${title}`);
  const tel = telHref(property.lawyer_phone);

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
    { label: "ימים למכרז", value: auctionCountdownLabel(property.days_to_auction) },
    { label: "עיר", value: property.city },
    ...(property.area?.neighborhood ? [{ label: "שכונה", value: property.area.neighborhood }] : []),
    { label: "כתובת", value: property.address },
    { label: "סוג", value: propertyTypeLabel(property.property_type) },
    ...(property.size_sqm ? [{ label: "שטח", value: formatSqm(property.size_sqm) }] : []),
    { label: "סטטוס", value: propertyStatusLabel(property.status) },
    { label: "תוקף הפרסום", value: daysLeftLabel(property.days_left) },
  ];

  const contactRows: Fact[] = [
    { label: "משרד", value: property.law_firm },
    ...(property.receiver ? [{ label: "עורך דין", value: property.receiver.name }] : []),
    ...(property.lawyer_email
      ? [{ label: "אימייל", value: property.lawyer_email, dir: "ltr" as const }]
      : []),
    ...(property.lawyer_phone
      ? [{ label: "טלפון", value: property.lawyer_phone, dir: "ltr" as const }]
      : []),
  ];

  return (
    <>
      <PageHeader
        title={title}
        icon={<BuildingIcon />}
        actions={
          <Link
            href="/"
            className="inline-flex h-9 shrink-0 items-center rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-accent"
          >
            חזרה לרשימה
          </Link>
        }
      />
      <article className="mx-auto w-full max-w-[1200px] space-y-4 px-4 py-6 sm:px-6">
        <div className="overflow-hidden rounded-2xl border border-border bg-brand-tint">
          <div className="relative h-56 w-full sm:h-80 md:h-[28rem]">
            <PropertyMedia
              imageUrl={property.image_url}
              illustrative={property.image_is_illustrative}
              propertyType={property.property_type}
              alt={title}
              variant="hero"
            />
          </div>
        </div>
        {property.image_url && property.image_captured_at ? (
          <p className="text-xs text-muted-foreground">צולם ב-{formatDate(property.image_captured_at)}</p>
        ) : null}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{property.address}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex h-6 items-center rounded-full border border-border bg-card px-2.5 text-xs font-medium">
                {place}
              </span>
              <span className="inline-flex h-6 items-center rounded-md border border-border bg-muted px-2.5 text-xs font-medium text-muted-foreground">
                {propertyTypeLabel(property.property_type)}
              </span>
              <AuctionCountdownBadge days={property.days_to_auction} />
            </div>
            {property.min_price !== null ? (
              <p className="mt-4 text-2xl font-bold tabular-nums text-foreground">
                {formatShekel(property.min_price)}
              </p>
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">לא פורסם מחיר מינימום</p>
            )}
            <p className="text-xs text-muted-foreground">מחיר מינימום למכרז</p>
          </div>
          <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:min-w-44">
            {mailto ? (
              <a
                href={mailto}
                className="inline-flex h-9 items-center justify-center rounded-md bg-brand px-4 text-sm font-medium text-white shadow hover:bg-brand-hover"
              >
                פנייה לעורך הדין
              </a>
            ) : null}
            {tel ? (
              <a
                href={tel}
                className={
                  mailto
                    ? "inline-flex h-9 items-center justify-center rounded-md border border-input bg-transparent px-4 text-sm font-medium hover:bg-accent"
                    : "inline-flex h-9 items-center justify-center rounded-md bg-brand px-4 text-sm font-medium text-white shadow hover:bg-brand-hover"
                }
              >
                חיוג לעורך הדין
              </a>
            ) : null}
            {documentUrl ? (
              <a
                href={documentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-input bg-transparent px-4 text-sm font-medium hover:bg-accent"
              >
                <FileIcon />
                מסמך המכרז
              </a>
            ) : (
              <p className="text-sm text-muted-foreground">לא צורף מסמך מכרז</p>
            )}
          </div>
        </div>

        <FactList title="המכרז" rows={saleRows} />
        {priceRows.length > 0 ? <FactList title="מחירים" rows={priceRows} /> : null}
        <p className="text-xs leading-5 text-muted-foreground">הסכומים כפי שפורסמו במכרז, ואינם שומת שמאי.</p>
        {property.market_comparison ? (
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-[15px] font-semibold text-foreground">השוואה לשוק</h2>
            <blockquote className="mt-3 text-sm leading-6">{property.market_comparison}</blockquote>
          </section>
        ) : null}
        <FactList title="יצירת קשר" rows={contactRows} />
        <p className="text-xs leading-5 text-muted-foreground">
          נסרק ב-{formatDate(property.scanned_at)}. בתוקף עד {formatDate(property.expires_at)}.
        </p>
      </article>
    </>
  );
}

type Fact = { label: string; value: string; dir?: "ltr" };

function FactList({ title, rows }: { title: string; rows: Fact[] }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <h2 className="mb-1 text-[15px] font-semibold text-foreground">{title}</h2>
      <dl>
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-baseline justify-between gap-4 border-b border-border py-2.5 last:border-0"
          >
            <dt className="text-[13px] text-muted-foreground">{row.label}</dt>
            <dd className="text-end text-[14px] font-medium break-words text-foreground" dir={row.dir}>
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
      <div className="h-16 animate-pulse border-b border-border bg-muted/60" />
      <p className="sr-only">טוענים את פרטי המכרז</p>
      <div className="mx-auto max-w-[1200px] space-y-4 px-4 py-6">
        <div className="h-24 animate-pulse rounded-2xl bg-muted" />
        <div className="h-48 animate-pulse rounded-2xl bg-muted" />
      </div>
    </div>
  );
}
