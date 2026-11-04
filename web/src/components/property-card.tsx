import Link from "next/link";
import { AuctionCountdownBadge } from "@/components/days-left-badge";
import { CameraIcon } from "@/components/icons";
import { PropertyMedia } from "@/components/property-media";
import { SaveHeart } from "@/components/save-heart";
import { formatShekel, formatShortDateTime, formatSqm } from "@/lib/format";
import { auctionCountdownLabel, propertyTypeLabel } from "@/lib/labels";
import { roomsFromName } from "@/lib/rooms";
import type { PropertyListItem } from "@/lib/data/repository";

export function PropertyCard({
  property,
  layout,
  detailsHref,
  saleLabel,
  frame = "classic",
}: {
  property: PropertyListItem;
  layout: "cards" | "list";
  /** Defaults to `/properties/[id]`. */
  detailsHref?: string;
  /** Omitted on the feed, so those cards render exactly as before. */
  saleLabel?: string;
  /** Desktop feed grid: the product card fitted to a 3:4 frame. Phone cards and the map keep `classic`. */
  frame?: "classic" | "feature";
}) {
  const href = detailsHref ?? `/properties/${property.id}`;
  if (layout === "list") return <PropertySideCard property={property} href={href} />;
  if (frame === "feature") return <PropertySizedCard property={property} href={href} />;
  return <PropertyGridCard property={property} href={href} saleLabel={saleLabel} />;
}

/** Same vertical product card as the phone, fitted to the desktop 3:4 frame. */
function PropertySizedCard({ property, href }: { property: PropertyListItem; href: string }) {
  const title = property.name ?? property.address;
  const rooms = roomsLabel(property.rooms, property.name);
  const priceLabel = property.min_price !== null ? `מחיר מינימום ${formatShekel(property.min_price)}` : null;
  const auctionLine = property.auction_at
    ? `המכרז ב-${formatShortDateTime(property.auction_at)}`
    : "טרם נקבע מועד מכרז";
  return (
    <article className="group relative flex aspect-card w-full min-w-0 flex-col overflow-hidden rounded-2xl bg-card text-card-foreground shadow-lg transition duration-300 ease-out hover:-translate-y-1 hover:shadow-xl has-focus-visible:-translate-y-1 has-focus-visible:shadow-xl motion-reduce:translate-none motion-reduce:transform-none motion-reduce:transition-none motion-reduce:hover:translate-none motion-reduce:has-focus-visible:translate-none">
      <div className="relative min-h-0 flex-1 overflow-hidden bg-media-gradient">
        <PropertyMedia
          imageUrl={property.image_url}
          illustrative={property.image_is_illustrative}
          propertyType={property.property_type}
          alt={title}
          variant="showcase"
          city={property.city}
        />
        <div className="pointer-events-none absolute top-3 z-20 ltr:left-3 rtl:right-3">
          <AuctionCountdownBadge days={property.days_to_auction} />
        </div>
        <SaveHeart id={property.id} className="top-3 ltr:right-3 rtl:left-3" />
        <PhotoCountBadge count={property.photo_count} className="bottom-9 ltr:right-3 rtl:left-3" />
      </div>
      <div className="relative z-10 -mt-6 flex shrink-0 flex-col rounded-t-2xl bg-card px-3 pt-3 pb-3">
        <h2 className="truncate text-type-title text-foreground">{property.city}</h2>
        <p className="mt-0.5 truncate text-meta leading-5 text-muted">{property.address}</p>
        <div className="mt-2 flex h-12 flex-wrap content-start gap-1.5 overflow-hidden">
          <OutlineChip label={propertyTypeLabel(property.property_type)} />
          {property.size_sqm ? <OutlineChip label={formatSqm(property.size_sqm)} /> : null}
          {rooms ? <OutlineChip label={rooms} /> : null}
        </div>
        <p className={`mt-1 h-5 truncate text-meta font-medium leading-5 text-foreground ${priceLabel ? "" : "invisible"}`}>
          {priceLabel ?? "מחיר"}
        </p>
        <p className="h-5 truncate text-meta leading-5 text-muted">{auctionLine}</p>
        <p className="h-5 truncate text-meta leading-5 text-muted">כונס הנכסים: {property.law_firm}</p>
      </div>
      <CardLink href={href} label={`לפרטים, ${property.city}, ${property.address}`} rounded="rounded-2xl" />
    </article>
  );
}

function PropertyGridCard({
  property,
  href,
  saleLabel,
}: {
  property: PropertyListItem;
  href: string;
  saleLabel?: string;
}) {
  const title = property.name ?? property.address;
  const rooms = roomsLabel(property.rooms, property.name);
  const parcel = parcelLine(property.gush, property.helka, property.sub_helka);
  const auctionLine = property.auction_at
    ? `המכרז ב-${formatShortDateTime(property.auction_at)}`
    : "טרם נקבע מועד מכרז";
  const priceLabel = property.min_price !== null ? `מחיר מינימום ${formatShekel(property.min_price)}` : null;
  return (
    <article className="group relative flex h-full w-full flex-col overflow-hidden rounded-3xl bg-card text-card-foreground shadow-lg transition duration-300 ease-out hover:-translate-y-1 hover:shadow-xl has-focus-visible:-translate-y-1 has-focus-visible:shadow-xl motion-reduce:translate-none motion-reduce:transform-none motion-reduce:transition-none motion-reduce:hover:translate-none motion-reduce:has-focus-visible:translate-none">
      <div className="relative h-72 w-full shrink-0 overflow-hidden bg-media-gradient">
        <PropertyMedia
          imageUrl={property.image_url}
          illustrative={property.image_is_illustrative}
          propertyType={property.property_type}
          alt={title}
          variant="showcase"
          city={property.city}
        />
        <div className="pointer-events-none absolute top-4 z-20 ltr:left-4 rtl:right-4">
          <AuctionCountdownBadge days={property.days_to_auction} />
        </div>
        <SaveHeart id={property.id} />
        <PhotoCountBadge count={property.photo_count} className="bottom-13 ltr:right-4 rtl:left-4" />
      </div>
      <div className="relative z-10 -mt-10 flex flex-1 flex-col rounded-t-3xl bg-card px-6 pt-6 pb-6">
        {saleLabel ? (
          <p className="mb-3">
            <span className="inline-flex h-6 items-center rounded-full bg-tint px-2.5 text-badge text-title">
              {saleLabel}
            </span>
          </p>
        ) : null}
        <h2 className="h-9 truncate text-display tracking-tight text-foreground">{property.city}</h2>
        <p className="mt-1 h-6 truncate text-meta leading-6 text-muted">{property.address}</p>
        <div className="mt-4 flex h-16 flex-wrap content-start gap-2 overflow-hidden">
          <OutlineChip label={propertyTypeLabel(property.property_type)} />
          {property.size_sqm ? <OutlineChip label={formatSqm(property.size_sqm)} /> : null}
          {rooms ? <OutlineChip label={rooms} /> : null}
          {priceLabel ? <OutlineChip label={priceLabel} /> : null}
        </div>
        <div className="mt-3 h-18 text-body leading-6 text-muted">
          <p className="h-6 truncate">{auctionLine}</p>
          <p className={`h-6 truncate ${parcel ? "" : "invisible"}`} aria-hidden={parcel ? undefined : true}>
            {parcel ?? "גוש"}
          </p>
          <p className="h-6 truncate">כונס הנכסים: {property.law_firm}</p>
        </div>
      </div>
      <CardLink href={href} label={`לפרטים, ${property.city}, ${property.address}`} rounded="rounded-3xl" />
    </article>
  );
}

function CardLink({ href, label, rounded }: { href: string; label: string; rounded: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className={`absolute inset-0 z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${rounded}`}
    />
  );
}

function PropertySideCard({ property, href }: { property: PropertyListItem; href: string }) {
  const title = property.name ?? property.address;
  const rooms = roomsLabel(property.rooms, property.name);
  const price = property.min_price !== null ? formatShekel(property.min_price) : null;
  const chips = [
    propertyTypeLabel(property.property_type),
    property.size_sqm ? formatSqm(property.size_sqm) : null,
    rooms,
  ].filter((chip): chip is string => Boolean(chip));
  const label = [property.city, property.address, ...chips, price, auctionCountdownLabel(property.days_to_auction)]
    .filter(Boolean)
    .join(", ");
  return (
    <article className="relative h-28 overflow-hidden rounded-2xl bg-card text-card-foreground shadow">
      <div className="flex h-full">
        <div className="relative h-full w-1/3 shrink-0 overflow-hidden rounded-s-2xl bg-media-gradient">
          <PropertyMedia
            imageUrl={property.image_url}
            illustrative={property.image_is_illustrative}
            propertyType={property.property_type}
            alt={title}
            variant="side"
            city={property.city}
          />
          <div className="pointer-events-none absolute top-1 right-1 left-1 z-20 flex">
            <AuctionCountdownBadge days={property.days_to_auction} dense />
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-1.5">
          <h2 className="truncate text-h3 leading-5 text-foreground">
            <span className="font-bold">{property.city}</span>
            <span className="sr-only">, {property.address}</span>
          </h2>
          <p className="truncate text-caption leading-4 text-muted">{property.address}</p>
          <div className="mt-0.5 flex h-6 flex-nowrap gap-1 overflow-hidden">
            {chips.map((chip) => (
              <CompactChip key={chip} label={chip} />
            ))}
          </div>
        </div>
        {price ? (
          <p className="flex shrink-0 items-center pe-1 text-meta whitespace-nowrap text-foreground">
            <span className="font-bold">{price}</span>
          </p>
        ) : null}
      </div>
      <Link
        href={href}
        aria-label={label}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </article>
  );
}

/** "12 תמונות" on the image. Only when there is more than the cover to see. */
function PhotoCountBadge({ count, className }: { count: number | undefined; className: string }) {
  if (!count || count < 2) return null;
  return (
    <span
      className={`pointer-events-none absolute z-20 inline-flex h-6 items-center gap-1 rounded-lg bg-title/80 px-2 text-badge tabular-nums text-primary-foreground ${className}`}
    >
      <CameraIcon />
      {count}
      <span className="sr-only"> תמונות</span>
    </span>
  );
}

function CompactChip({ label }: { label: string }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center rounded-full border border-border px-1.5 text-chip text-foreground">
      {label}
    </span>
  );
}

function OutlineChip({ label }: { label: string }) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center rounded-full border border-border px-3 py-1 text-chip text-foreground">
      <span className="truncate">{label}</span>
    </span>
  );
}

/** Prefer the rooms column. 3.5 renders as "3.5 חדרים" and 3 as "3 חדרים". Otherwise parse the name. */
function roomsLabel(rooms: number | null | undefined, name: string | null): string | null {
  if (rooms != null && Number.isFinite(rooms)) {
    const rounded = Math.round(rooms * 10) / 10;
    const count = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    return `${count} חדרים`;
  }
  return roomsFromName(name);
}

/** Keep the description slot either way. Hide the words unless both גוש and חלקה are present. */
function parcelLine(
  gush: number | null | undefined,
  helka: number | null | undefined,
  subHelka: number | null | undefined,
): string | null {
  if (gush == null || helka == null) return null;
  const line = `גוש ${gush} חלקה ${helka}`;
  return subHelka != null ? `${line} תת-חלקה ${subHelka}` : line;
}
