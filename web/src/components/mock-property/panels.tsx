import type { ReactNode } from "react";
import { BuildingIcon, CalendarIcon, FileIcon, MapPinIcon } from "@/components/icons";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import { PropertyDetailMap } from "@/components/map/map-clients";
import { AuctionCountdownBadge } from "@/components/days-left-badge";
import { mailtoHref, telHref } from "@/lib/format";
import { mapboxPublicToken } from "@/lib/map/token";
import { MOCK_PROPERTY_LAYERS, mockMapNeedsToken } from "@/lib/mock-property/basemap";
import type { CompRow, DealsBody, Fact, MockPropertyView, ReceiverField, Stat } from "@/lib/mock-property/view";
import { PurchaseButtons } from "@/components/mock-property/unlock";

const card = "rounded-2xl bg-card p-5 shadow-lg sm:p-6";

function CardTitle({ id, icon, children }: { id: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <h2 id={id} className="mb-4 flex items-center gap-2 text-h2 text-foreground">
      {icon ? <span className="text-primary">{icon}</span> : null}
      {children}
    </h2>
  );
}

export function OverviewPanel({ view }: { view: MockPropertyView }) {
  const showFeatures = view.features.length > 0 || view.featureExtras.length > 0;
  const showHeadline = view.stats.length >= 2;
  if (!showHeadline && view.keyFacts.length === 0 && !showFeatures) return null;
  return (
    <div className="space-y-6">
      {showHeadline || view.keyFacts.length > 0 ? (
        <section className={card} aria-labelledby="facts-heading">
          <CardTitle id="facts-heading">נתונים מרכזיים</CardTitle>
          {showHeadline ? <StatRow stats={view.stats} /> : null}
          {view.keyFacts.length > 0 ? <FactList rows={view.keyFacts} dividedFromAbove={showHeadline} /> : null}
        </section>
      ) : null}
      {showFeatures ? (
        <section className={card} aria-labelledby="features-heading">
          <CardTitle id="features-heading" icon={<BuildingIcon className="h-5 w-5" />}>
            מאפייני הנכס
          </CardTitle>
          {view.features.length > 0 ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {view.features.map((feature) => (
                <li key={feature.label} className="rounded-lg border border-border px-3 py-3">
                  <p className="text-meta text-muted">{feature.label}</p>
                  <p className="mt-1 text-body font-medium text-title">{feature.value}</p>
                </li>
              ))}
            </ul>
          ) : null}
          {view.featureExtras.length > 0 ? <FactList rows={view.featureExtras} /> : null}
        </section>
      ) : null}
    </div>
  );
}

function StatRow({ stats }: { stats: readonly Stat[] }) {
  return (
    <dl className="flex flex-wrap gap-y-3">
      {stats.map((stat, index) => (
        <div
          key={stat.label}
          className={`flex flex-col gap-0.5 px-4 first:ps-0 sm:px-6 ${index > 0 ? "border-s border-border" : ""}`}
        >
          <dt className="order-last text-meta text-muted">{stat.label}</dt>
          <dd className="text-h1 tabular-nums text-title">
            {stat.value}
            {stat.suffix ? <span className="text-meta font-medium text-muted">{stat.suffix}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function LegalPanel({ view }: { view: MockPropertyView }) {
  if (view.legal.state === "hidden") return null;
  return (
    <section className={card} aria-labelledby="legal-heading">
      <CardTitle id="legal-heading">מצב משפטי</CardTitle>
      <FactList rows={view.legal.value} />
    </section>
  );
}

export function LocationPanel({ view }: { view: MockPropertyView }) {
  const location = view.location;
  if (!location) return null;
  const token = mapboxPublicToken();
  const map = location.map;
  return (
    <section className="overflow-hidden rounded-2xl bg-card shadow-lg" aria-labelledby="location-heading">
      <div className="px-5 pt-5 sm:px-6">
        <CardTitle id="location-heading" icon={<MapPinIcon className="h-5 w-5" />}>
          מיקום ותכנון
        </CardTitle>
      </div>
      {map ? (
        token || !mockMapNeedsToken(MOCK_PROPERTY_LAYERS) ? (
          <PropertyDetailMap
            token={token ?? ""}
            listing={{ id: view.id, lat: map.lat, lng: map.lng, address: map.address }}
            parcel={map.parcel}
            markerLabel={map.markerLabel}
            layers={MOCK_PROPERTY_LAYERS}
            parcelOutline="amber"
            frameClassName="rounded-2xl"
          />
        ) : (
          <MapPlaceholder layout="mini" reason="missing-token" />
        )
      ) : null}
      <div className="space-y-3 px-5 py-5 sm:px-6">
        {location.parcel.state === "open" ? (
          <p className="text-body font-medium text-foreground">
            {location.parcel.value.approximate ? (
              <span className="mb-1 block text-meta font-normal text-muted">מיקום החלקה משוער</span>
            ) : null}
            {location.parcel.value.line}
          </p>
        ) : null}
        {location.notes.map((note) => (
          <p key={note} className="text-meta text-muted">
            {note}
          </p>
        ))}
      </div>
    </section>
  );
}

export function DealsPanel({ view }: { view: MockPropertyView }) {
  const deals = view.deals;
  if (!deals) return null;
  return (
    <section className={`${card} space-y-6`} aria-labelledby="deals-heading">
      <CardTitle id="deals-heading">עסקאות באזור</CardTitle>
      <DealsBody body={deals} />
    </section>
  );
}

function DealsBody({ body }: { body: DealsBody }) {
  return (
    <>
      {body.summary ? <p className="text-body leading-6 text-foreground">{body.summary}</p> : null}
      {body.notes.map((note) => (
        <p key={note} className="text-meta text-muted">
          {note}
        </p>
      ))}
      <div className="grid gap-4 sm:grid-cols-2">
        {body.medianAmount ? <Metric label="חציון מחיר העסקה" value={body.medianAmount} /> : null}
        {body.avgAmount ? <Metric label="ממוצע מחיר העסקה" value={body.avgAmount} /> : null}
      </div>
      {body.ppsqm ? (
        <div>
          <Metric label="חציון מחיר למ״ר" value={body.ppsqm.median} />
          {body.ppsqm.low && body.ppsqm.high ? (
            <RangeBar
              low={body.ppsqm.low}
              high={body.ppsqm.high}
              lowMark={body.ppsqm.lowMark}
              highMark={body.ppsqm.highMark}
              medianMark={body.ppsqm.medianMark}
              rangeLine={body.ppsqm.rangeLine}
              endsFit={body.ppsqm.endsFit}
              bandStart={body.ppsqm.bandStart}
              bandEnd={body.ppsqm.bandEnd}
              marker={body.ppsqm.marker}
            />
          ) : null}
        </div>
      ) : null}
      {body.similar ? (
        <div className="space-y-2">
          <p className="text-body font-medium text-foreground">{body.similar.countLabel}</p>
          {body.similar.ppsqm ? <p className="text-meta text-muted">חציון למ״ר {body.similar.ppsqm}</p> : null}
          {body.similar.amount ? <p className="text-meta text-muted">חציון מחיר עסקה {body.similar.amount}</p> : null}
        </div>
      ) : null}
      <Estimate estimate={body.estimate} />
      <SameParcel block={body.sameParcel} />
      {body.sameParcelComps.length > 0 ? <CompList title={body.sameParcelListTitle ?? undefined} rows={body.sameParcelComps} /> : null}
      {body.similarComps.length > 0 ? <CompList title={body.similarListTitle ?? undefined} rows={body.similarComps} /> : null}
    </>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-meta text-muted">{label}</p>
      <p className="text-h2 tabular-nums text-title">{value}</p>
    </div>
  );
}

function RangeBar({
  low,
  high,
  lowMark,
  highMark,
  medianMark,
  rangeLine,
  endsFit,
  bandStart,
  bandEnd,
  marker,
}: {
  low: string;
  high: string;
  lowMark: string | null;
  highMark: string | null;
  medianMark: string | null;
  rangeLine: string | null;
  endsFit: boolean;
  bandStart: number | null;
  bandEnd: number | null;
  marker: number | null;
}) {
  if (bandStart == null || bandEnd == null || !(bandEnd > bandStart)) return null;
  const start = bandStart * 100;
  const width = (bandEnd - bandStart) * 100;
  const mark = marker ?? (bandStart + bandEnd) / 2;
  const separate = endsFit && lowMark && highMark;
  return (
    <div className="mt-3 w-full max-w-90">
      <div className="relative h-5 text-caption tabular-nums text-muted">
        {medianMark ? <TrackCaption at={mark}>{medianMark}</TrackCaption> : null}
      </div>
      <div className="relative h-3" role="img" aria-label={`טווח ${low} עד ${high}`}>
        <div className="absolute inset-x-0 top-1 h-2 rounded-full border border-border bg-secondary" />
        <div className="absolute top-1 h-2 rounded-full bg-primary/35" style={{ insetInlineStart: `${start}%`, width: `${width}%` }} />
        <div
          className="absolute top-0 size-3 rounded-full border-2 border-surface bg-primary ltr:-translate-x-1/2 rtl:translate-x-1/2"
          style={{ insetInlineStart: `${mark * 100}%` }}
        />
      </div>
      {separate ? (
        <div className="relative mt-1 h-5 text-caption tabular-nums text-muted">
          <TrackCaption at={bandStart}>{lowMark}</TrackCaption>
          <TrackCaption at={bandEnd}>{highMark}</TrackCaption>
        </div>
      ) : rangeLine ? (
        <p className="mt-1 text-caption tabular-nums text-muted">
          <bdi dir="ltr">{rangeLine}</bdi>
        </p>
      ) : null}
    </div>
  );
}

/** A caption on the same inline-start scale as the band. dir=ltr stays inside the text. */
function TrackCaption({ at, children }: { at: number; children: string }) {
  const pct = Math.min(100, Math.max(0, at * 100));
  if (pct <= 20) {
    return (
      <span className="absolute" style={{ insetInlineStart: `${pct}%` }}>
        <bdi dir="ltr">{children}</bdi>
      </span>
    );
  }
  if (pct >= 80) {
    return (
      <span className="absolute" style={{ insetInlineEnd: `${100 - pct}%` }}>
        <bdi dir="ltr">{children}</bdi>
      </span>
    );
  }
  return (
    <span className="absolute ltr:-translate-x-1/2 rtl:translate-x-1/2" style={{ insetInlineStart: `${pct}%` }}>
      <bdi dir="ltr">{children}</bdi>
    </span>
  );
}

function Estimate({ estimate }: { estimate: DealsBody["estimate"] }) {
  if (estimate.state === "hidden") return null;
  return (
    <div className="rounded-lg border border-border p-4">
      <p className="text-meta text-muted">{estimate.label}</p>
      <p className="text-h1 tabular-nums text-primary">{estimate.amount}</p>
      <p className="mt-2 text-meta leading-6 text-muted">{estimate.note}</p>
      <p className="mt-2 text-meta leading-6 text-muted">{estimate.disclaimer}</p>
      {estimate.gap ? <p className="mt-2 text-meta text-foreground">{estimate.gap}</p> : null}
    </div>
  );
}

function SameParcel({ block }: { block: DealsBody["sameParcel"] }) {
  if (block.state === "hidden") return null;
  if (block.state === "none") return <p className="text-body text-muted">אין עסקאות באותה חלקה.</p>;
  return (
    <div className="space-y-1">
      <p className="text-body font-medium text-foreground">{block.countLabel}</p>
      {block.lastDate ? <p className="text-meta text-muted">עסקה אחרונה {block.lastDate}</p> : null}
      {block.amount ? <p className="text-meta text-muted">חציון מחיר {block.amount}</p> : null}
      {block.ppsqm ? <p className="text-meta text-muted">חציון למ״ר {block.ppsqm}</p> : null}
    </div>
  );
}

function CompList({ title, rows }: { title?: string; rows: readonly CompRow[] }) {
  return (
    <div>
      {title ? <h3 className="mb-2 text-h3 text-foreground">{title}</h3> : null}
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.key} className="py-3">
            <p className="text-body font-medium text-foreground">
              <span className="tabular-nums">{row.date}</span>
              {row.nature ? <span className="font-normal text-muted"> · {row.nature}</span> : null}
            </p>
            <p className="mt-1 text-meta text-foreground">{[row.amount, row.area, row.rooms, row.ppsqm, row.distance].filter(Boolean).join(" · ")}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FactList({ rows, dividedFromAbove = false }: { rows: readonly Fact[]; dividedFromAbove?: boolean }) {
  return (
    <dl>
      {rows.map((row, index) => (
        <div
          key={row.label}
          className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 border-border py-3 ${index === 0 && !dividedFromAbove ? "" : "border-t"}`}
        >
          <dt className="text-meta text-muted">{row.label}</dt>
          <dd className="text-body font-medium text-foreground" dir={/^\d{2}\.\d{2}\.\d{4}/.test(row.value) ? "ltr" : undefined}>
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function AuctionPanel({ view }: { view: MockPropertyView }) {
  const auction = view.auction;
  if (!auction) return null;
  return (
    <div className="space-y-6">
      {auction.when ? (
        <section className="rounded-2xl bg-primary p-5 text-primary-foreground shadow-lg sm:p-6" aria-labelledby="auction-heading">
          <h2 id="auction-heading" className="mb-4 flex items-center gap-2 text-h2">
            <CalendarIcon className="h-5 w-5" />
            מועד המכרז
          </h2>
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-lg bg-surface text-title">
              <span className="text-h2 tabular-nums">{auction.when.day}</span>
              <span className="text-label">{auction.when.month}</span>
            </div>
            <div className="min-w-0">
              <p className="text-body-lg" dir="ltr">
                {auction.when.dateLine}
              </p>
              <div className="mt-2">
                {auction.when.days != null && auction.when.days < 0 ? (
                  <p className="text-body">מועד המכרז עבר</p>
                ) : (
                  <AuctionCountdownBadge days={auction.when.days} />
                )}
              </div>
            </div>
          </div>
          {auction.status ? <p className="mt-4 text-body">סטטוס: {auction.status}</p> : null}
        </section>
      ) : null}
      {auction.receiver ? (
        <section className={card} aria-labelledby="receiver-heading">
          <CardTitle id="receiver-heading">כונס הנכסים</CardTitle>
          <ReceiverLines fields={auction.receiver} subject={view.heading} />
        </section>
      ) : null}
      {auction.sourceUrl ? (
        <p className="text-body">
          <a href={auction.sourceUrl} className="text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            מקור המכרז
          </a>
        </p>
      ) : null}
      <p className="text-meta leading-6 text-muted">כדאי לעיין במסמכי המכרז המלאים לפני שמחליטים.</p>
    </div>
  );
}

function ReceiverLines({ fields, subject }: { fields: readonly ReceiverField[]; subject: string }) {
  return (
    <dl>
      {fields.map((field) => (
        <div key={field.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-border py-3 first:border-t-0">
          <dt className="text-meta text-muted">{field.label}</dt>
          <dd className="text-body font-medium text-foreground">
            {field.value ? <ReceiverValue field={field} subject={subject} /> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ReceiverValue({ field, subject }: { field: ReceiverField; subject: string }) {
  if (!field.value) return null;
  if (field.key === "phone") {
    const href = telHref(field.value);
    return href ? (
      <a dir="ltr" href={href} className="text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {field.value}
      </a>
    ) : (
      <span dir="ltr">{field.value}</span>
    );
  }
  if (field.key === "email") {
    const href = mailtoHref(field.value, `פנייה לגבי ${subject}`);
    return href ? (
      <a dir="ltr" href={href} className="text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {field.value}
      </a>
    ) : (
      <span dir="ltr">{field.value}</span>
    );
  }
  return field.value;
}

const basicRows: { key: keyof MockPropertyView["basic"]; label: string }[] = [
  { key: "typeLabel", label: "סוג" },
  { key: "city", label: "עיר" },
  { key: "street", label: "רחוב" },
  { key: "size", label: "שטח" },
  { key: "rooms", label: "חדרים" },
  { key: "auction", label: "מועד המכרז" },
];

/** Optional pre-purchase card. No map, no polygon, no tabs. */
export function PrePurchasePanel({ view }: { view: MockPropertyView }) {
  const rows = basicRows.flatMap((row) => {
    const value = view.basic[row.key];
    return value ? [{ key: row.key, label: row.label, value }] : [];
  });
  return (
    <section className={card} aria-labelledby="preview-heading">
      <p className="mb-3">
        <span className="inline-flex h-6 items-center rounded-full bg-tint px-2.5 text-badge text-title">{view.badge}</span>
      </p>
      <h1 id="preview-heading" className="text-display tracking-tight text-title">
        {view.basic.typeLabel}
        {view.basic.city ? ` · ${view.basic.city}` : ""}
      </h1>
      <dl className="mt-4">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-border py-3 first:border-t-0">
            <dt className="text-meta text-muted">{row.label}</dt>
            <dd className="text-body font-medium text-foreground" dir={row.key === "auction" ? "ltr" : undefined}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-meta leading-6 text-muted">פתיחת הדף נשארת פתוחה. מנוי פותח את כל הנכסים.</p>
      <div className="mt-4">
        <PurchaseButtons />
      </div>
    </section>
  );
}

export function DocumentsPanel({ view }: { view: MockPropertyView }) {
  const documents = view.documents;
  if (!documents) return null;
  return (
    <section className={card} aria-labelledby="documents-heading">
      <CardTitle id="documents-heading" icon={<FileIcon className="h-5 w-5" />}>
        מסמכים
      </CardTitle>
      <ul className="space-y-2">
        {documents.names.map((name, index) => (
          <li key={`${name}-${index}`} className="flex items-start gap-2 border-t border-border py-3 text-body text-foreground first:border-t-0">
            <FileIcon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>{name}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
