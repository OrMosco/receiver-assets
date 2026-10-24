import Link from "next/link";
import { buttonClass } from "@/components/button";
import { CardMenu, type CardMenuItem } from "@/components/card-menu";
import { AuctionCountdownBadge } from "@/components/days-left-badge";
import { ChevronIcon, MapPinIcon, MaximizeIcon } from "@/components/icons";
import { PropertyMedia } from "@/components/property-media";
import { formatRelative, formatShekel, formatShortDateTime, formatSqm, mailtoHref, safeHttpUrl, telHref } from "@/lib/format";
import { auctionCountdownLabel, propertyTypeLabel } from "@/lib/labels";
import { roomsFromName } from "@/lib/rooms";
import type { PropertyListItem } from "@/lib/data/repository";

export function PropertyCard({
  property,
  layout,
}: {
  property: PropertyListItem;
  layout: "cards" | "list" | "side";
}) {
  if (layout === "list") return <PropertyListRow property={property} />;
  if (layout === "side") return <PropertySideCard property={property} />;
  return <PropertyGridCard property={property} />;
}

function PropertyGridCard({ property }: { property: PropertyListItem }) {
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
      </div>
      <div className="relative z-10 -mt-10 flex flex-1 flex-col rounded-t-3xl bg-card px-6 pt-6 pb-6">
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
        <div className="mt-auto pt-6">
          <Link
            href={`/properties/${property.id}`}
            aria-label={`לפרטים, ${property.city}, ${property.address}`}
            className={buttonClass(
              "primary",
              "w-full px-4 duration-200 ease-out group-hover:bg-primary-hover group-has-focus-visible:bg-primary-hover focus-visible:bg-primary-hover motion-reduce:transition-none",
            )}
          >
            לפרטים
          </Link>
        </div>
      </div>
    </article>
  );
}

function PropertySideCard({ property }: { property: PropertyListItem }) {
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
        href={`/properties/${property.id}`}
        aria-label={label}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </article>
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

function PropertyListRow({ property }: { property: PropertyListItem }) {
  const title = property.name ?? property.address;
  return (
    <article className="group relative">
      <div className="flex w-full flex-row overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm transition-shadow duration-200 hover:shadow-md">
        <div className="relative h-24 w-24 shrink-0 overflow-hidden sm:h-28 sm:w-36 md:h-29 md:w-40">
          <PropertyMedia
            imageUrl={property.image_url}
            illustrative={property.image_is_illustrative}
            propertyType={property.property_type}
            alt={title}
            variant="list"
          />
        </div>
        <div className="relative flex min-w-0 flex-1 flex-col justify-center gap-2 py-2.5 pe-11 ps-3 sm:px-4 sm:py-3 md:flex-row md:items-center md:gap-6 md:pe-12">
          <div className="min-w-0 md:flex-lead">
            <Identity property={property} />
            <Location city={property.city} address={property.address} />
          </div>
          <div className="min-w-0 md:flex-1">
            <MetaChips property={property} />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 md:w-36 md:shrink-0 md:flex-col md:items-stretch lg:w-44">
            <AuctionCountdownBadge days={property.days_to_auction} />
            {property.size_sqm ? <AreaPill value={formatSqm(property.size_sqm)} /> : null}
          </div>
          <Footer property={property} />
        </div>
      </div>
      <CardLink property={property} title={title} />
      <div className="absolute top-2 z-20 opacity-100 ltr:right-2 rtl:left-2 md:opacity-0 md:transition-opacity md:duration-200 md:group-hover:opacity-100 md:focus-within:opacity-100">
        <CardMenu items={menuItems(property, title)} />
      </div>
    </article>
  );
}

function CardLink({ property, title }: { property: PropertyListItem; title: string }) {
  const label = [title, property.city, property.address, auctionCountdownLabel(property.days_to_auction)]
    .filter(Boolean)
    .join(", ");
  return (
    <Link
      href={`/properties/${property.id}`}
      aria-label={label}
      className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    />
  );
}

function Identity({ property }: { property: PropertyListItem }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="truncate text-meta tabular-nums">
        <span className="text-caption font-normal text-muted">סוג: </span>
        <span className="font-medium text-foreground">{propertyTypeLabel(property.property_type)}</span>
        {property.min_price !== null ? (
          <>
            <span className="text-caption font-normal text-muted"> · </span>
            <span className="font-medium text-foreground">{formatShekel(property.min_price)}</span>
          </>
        ) : null}
      </span>
    </div>
  );
}

function Location({ city, address }: { city: string; address: string }) {
  return (
    <div className="mt-1 flex items-start gap-1.5">
      <MapPinIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-sm font-semibold leading-snug text-foreground sm:text-lead">
          {city}
        </span>
        <span className="truncate text-small text-muted sm:text-meta">
          {address}
        </span>
      </div>
    </div>
  );
}

function MetaChips({ property }: { property: PropertyListItem }) {
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      <span className="inline-flex max-w-full items-center rounded-lg border border-border bg-secondary px-2.5 py-0.5 text-chip text-muted">
        <span className="truncate">{propertyTypeLabel(property.property_type)}</span>
      </span>
      {property.auction_at ? (
        <span className="inline-flex max-w-full items-center rounded-lg border border-border bg-secondary px-2.5 py-0.5 text-chip text-muted">
          <span className="truncate">{formatShortDateTime(property.auction_at)}</span>
        </span>
      ) : null}
      <span className="inline-flex max-w-full items-center rounded-lg border border-border bg-secondary px-2.5 py-0.5 text-chip text-muted">
        <span className="truncate">{property.law_firm}</span>
      </span>
    </div>
  );
}

function Footer({ property }: { property: PropertyListItem }) {
  const when = formatRelative(property.scanned_at);
  return (
    <div className="flex min-w-0 items-center gap-2 md:w-28 md:shrink-0 lg:w-32">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-label text-muted">
          {initials(property.law_firm)}
        </span>
        <span className="truncate text-xs text-muted" title={`${property.law_firm} · ${when}`}>
          {when}
        </span>
      </div>
      <ChevronIcon className="h-4 w-4 shrink-0 text-muted opacity-0 transition-opacity duration-200 group-hover:opacity-100 rtl:-scale-x-100" />
    </div>
  );
}

function AreaPill({ value }: { value: string }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-border/50 bg-card/95 px-2.5 text-xs font-semibold text-foreground tabular-nums shadow-sm backdrop-blur-sm">
      <MaximizeIcon className="h-3 w-3 shrink-0 text-muted" />
      <span>{value}</span>
    </span>
  );
}

function menuItems(property: PropertyListItem, title: string): CardMenuItem[] {
  const items: CardMenuItem[] = [
    { kind: "link", label: "פתיחת הנכס", href: `/properties/${property.id}` },
  ];
  const documentUrl = safeHttpUrl(property.document_url);
  if (documentUrl) {
    items.push({ kind: "link", label: "מסמך המכרז", href: documentUrl, external: true });
  }
  const mailto = mailtoHref(property.lawyer_email, `פנייה לגבי ${title}`);
  if (mailto) {
    items.push({ kind: "link", label: "פנייה לעורך הדין", href: mailto, external: true });
  }
  const tel = telHref(property.lawyer_phone);
  if (tel) {
    items.push({ kind: "link", label: "חיוג לעורך הדין", href: tel, external: true });
  }
  items.push({ kind: "copy", label: "העתקת כתובת", value: `${property.address}, ${property.city}` });
  return items;
}

function initials(name: string): string {
  const words = name
    .split(/\s+/)
    .map((word) => word.replace(/[״"']/g, ""))
    .filter((word) => word.length > 1 && !word.startsWith("עו"));
  const picked = (words.length > 0 ? words : [name]).slice(0, 2);
  return picked.map((word) => word[0] ?? "").join("");
}
