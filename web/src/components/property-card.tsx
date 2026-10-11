import Link from "next/link";
import { DaysLeftBadge } from "@/components/days-left-badge";
import { formatShekel, formatShortDateTime, formatSqm } from "@/lib/format";
import { areaPlaceLabel, propertyTypeLabel } from "@/lib/labels";
import type { PropertyListItem } from "@/lib/data/repository";

export function PropertyCard({ property }: { property: PropertyListItem }) {
  const title = property.name ?? property.address;
  const place = areaPlaceLabel(property.area, property.city);
  const facts = [property.size_sqm ? formatSqm(property.size_sqm) : null, place].filter(
    (fact): fact is string => Boolean(fact),
  );

  return (
    <Link
      href={`/properties/${property.id}`}
      className="block rounded-xl border border-line bg-card p-4 shadow-[0_1px_0_rgba(28,36,48,0.04)] transition hover:border-brass"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold tracking-wide text-pine">
          {propertyTypeLabel(property.property_type)}
        </p>
        <DaysLeftBadge days={property.days_left} />
      </div>
      <h2 className="mt-2 font-serif text-xl leading-snug text-ink">{title}</h2>
      <p className="mt-1 text-sm leading-6 text-muted">{property.address}</p>
      {facts.length > 0 ? <p className="mt-2 text-sm text-ink">{facts.join(" · ")}</p> : null}
      <dl className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted">מחיר מינימום</dt>
          <dd className="font-medium">
            {property.min_price === null ? "לא צוין" : formatShekel(property.min_price)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 text-muted">מועד המכרז</dt>
          <dd className="text-end font-medium">
            {property.auction_at ? formatShortDateTime(property.auction_at) : "טרם נקבע"}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-muted">{property.law_firm}</p>
    </Link>
  );
}
