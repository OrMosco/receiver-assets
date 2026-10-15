import Link from "next/link";
import { CardMenu, type CardMenuItem } from "@/components/card-menu";
import { DaysLeftBadge } from "@/components/days-left-badge";
import { ChevronIcon, MapPinIcon, MaximizeIcon } from "@/components/icons";
import { formatRelative, formatShekel, formatShortDateTime, formatSqm, mailtoHref, safeHttpUrl } from "@/lib/format";
import { daysLeftLabel, propertyTypeLabel } from "@/lib/labels";
import type { PropertyListItem } from "@/lib/data/repository";

export function PropertyCard({
  property,
  layout,
}: {
  property: PropertyListItem;
  layout: "cards" | "list";
}) {
  if (layout === "list") return <PropertyListRow property={property} />;
  return <PropertyGridCard property={property} />;
}

function PropertyGridCard({ property }: { property: PropertyListItem }) {
  const title = property.name ?? property.address;
  return (
    <article className="group relative mx-auto flex h-[420px] w-full max-w-[372px] flex-col">
      <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
        <div className="relative h-48 w-full overflow-hidden">
          <MapPlaceholder id={property.id} />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/30 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/45 to-transparent" />
          {property.size_sqm ? (
            <div className="pointer-events-none absolute bottom-3 z-10 ltr:right-3 rtl:left-3">
              <AreaPill value={formatSqm(property.size_sqm)} />
            </div>
          ) : null}
          <div className="pointer-events-none absolute top-3 z-10 ltr:left-3 rtl:right-3">
            <DaysLeftBadge days={property.days_left} />
          </div>
        </div>
        <div className="flex flex-1 flex-col px-4 pb-3.5 pt-4">
          <Identity property={property} />
          <Location city={property.city} address={property.address} />
          <MetaChips property={property} />
          <Footer property={property} />
        </div>
      </div>
      <CardLink property={property} title={title} />
      <div className="absolute top-3 z-20 opacity-100 ltr:right-3 rtl:left-3 md:opacity-0 md:transition-opacity md:duration-200 md:group-hover:opacity-100 md:focus-within:opacity-100">
        <CardMenu items={menuItems(property, title)} />
      </div>
    </article>
  );
}

function PropertyListRow({ property }: { property: PropertyListItem }) {
  const title = property.name ?? property.address;
  return (
    <article className="group relative">
      <div className="flex w-full flex-row overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm transition-shadow duration-200 hover:shadow-md">
        <div className="relative h-24 w-24 shrink-0 overflow-hidden sm:h-28 sm:w-36 md:h-[7.25rem] md:w-40">
          <MapPlaceholder id={property.id} />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/40 to-transparent" />
        </div>
        <div className="relative flex min-w-0 flex-1 flex-col justify-center gap-2 py-2.5 pe-11 ps-3 sm:px-4 sm:py-3 md:flex-row md:items-center md:gap-6 md:pe-12">
          <div className="min-w-0 md:flex-[1.4]">
            <Identity property={property} compact />
            <Location city={property.city} address={property.address} compact />
          </div>
          <div className="min-w-0 md:flex-1">
            <MetaChips property={property} />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 md:w-36 md:shrink-0 md:flex-col md:items-stretch lg:w-44">
            <DaysLeftBadge days={property.days_left} />
            {property.size_sqm ? <AreaPill value={formatSqm(property.size_sqm)} /> : null}
          </div>
          <Footer property={property} inline />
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
  const label = [title, property.city, property.address, daysLeftLabel(property.days_left)]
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

function Identity({ property, compact = false }: { property: PropertyListItem; compact?: boolean }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className={`truncate tabular-nums ${compact ? "text-[13px]" : "text-[13.5px]"}`}>
        <span className="text-[11.5px] font-normal text-muted-foreground">סוג: </span>
        <span className="font-medium text-foreground">{propertyTypeLabel(property.property_type)}</span>
        {property.min_price !== null ? (
          <>
            <span className="text-[11.5px] font-normal text-muted-foreground"> · </span>
            <span className="font-medium text-foreground">{formatShekel(property.min_price)}</span>
          </>
        ) : null}
      </span>
    </div>
  );
}

function Location({ city, address, compact = false }: { city: string; address: string; compact?: boolean }) {
  return (
    <div className={`flex items-start gap-1.5 ${compact ? "mt-1" : "mt-2"}`}>
      <MapPinIcon className={`mt-0.5 shrink-0 text-muted-foreground ${compact ? "h-3.5 w-3.5" : "h-[15px] w-[15px]"}`} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className={`truncate font-semibold leading-snug text-foreground ${compact ? "text-sm sm:text-[15px]" : "text-[15px]"}`}>
          {city}
        </span>
        <span className={`truncate text-muted-foreground ${compact ? "text-[12px] sm:text-[13px]" : "text-[13px]"}`}>
          {address}
        </span>
      </div>
    </div>
  );
}

function MetaChips({ property }: { property: PropertyListItem }) {
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      <span className="inline-flex max-w-full items-center rounded-md border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
        <span className="truncate">{propertyTypeLabel(property.property_type)}</span>
      </span>
      {property.auction_at ? (
        <span className="inline-flex max-w-full items-center rounded-md border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
          <span className="truncate">{formatShortDateTime(property.auction_at)}</span>
        </span>
      ) : null}
      <span className="inline-flex max-w-full items-center rounded-md border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
        <span className="truncate">{property.law_firm}</span>
      </span>
    </div>
  );
}

function Footer({ property, inline = false }: { property: PropertyListItem; inline?: boolean }) {
  const when = formatRelative(property.scanned_at);
  return (
    <div
      className={
        inline
          ? "flex min-w-0 items-center gap-2 md:w-28 md:shrink-0 lg:w-32"
          : "mt-auto flex items-center justify-between gap-2 border-t border-border pt-3.5"
      }
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
          {initials(property.law_firm)}
        </span>
        <span className="truncate text-xs text-muted-foreground" title={`${property.law_firm} · ${when}`}>
          {when}
        </span>
      </div>
      <ChevronIcon className="shrink-0 text-muted-foreground opacity-0 transition-opacity duration-200 group-hover:opacity-100 rtl:-scale-x-100" />
    </div>
  );
}

function AreaPill({ value }: { value: string }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-border/50 bg-card/95 px-2.5 text-xs font-semibold text-foreground tabular-nums shadow-sm backdrop-blur-sm">
      <MaximizeIcon className="shrink-0 text-muted-foreground" />
      <span>{value}</span>
    </span>
  );
}

function MapPlaceholder({ id }: { id: string }) {
  const hue = 158 + (hash(id) % 36);
  return (
    <div className="absolute inset-0 overflow-hidden bg-muted transition-transform duration-500 ease-out group-hover:scale-[1.04]" aria-hidden>
      <div
        className="absolute inset-0 scale-125"
        style={{
          background: `linear-gradient(145deg, hsl(${hue} 38% 74%), hsl(${hue + 18} 24% 86%) 48%, hsl(198 28% 80%))`,
          filter: "blur(16px) saturate(1.3)",
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-br from-brand-strong/10 via-muted/25 to-sky-950/10" />
    </div>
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

function hash(value: string): number {
  let result = 0;
  for (const char of value) result = (result * 31 + char.charCodeAt(0)) >>> 0;
  return result;
}
