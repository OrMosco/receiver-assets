import Link from "next/link";
import { TrackedLink } from "@/components/analytics";
import { FollowButton } from "@/components/follow-button";
import { buttonClass } from "@/components/button";
import { AuctionCountdownBadge } from "@/components/days-left-badge";
import { BellIcon, CalendarCheckIcon, CalendarIcon, FileIcon, GavelIcon } from "@/components/icons";
import { PropertyCard } from "@/components/property-card";
import { SaveHeart } from "@/components/save-heart";
import type { PropertyDetail, PropertyListItem } from "@/lib/data/repository";
import { formatDate, formatDateTime, formatShekel, mailtoHref, telHref } from "@/lib/format";
import { auctionCountdownLabel, propertyStatusLabel } from "@/lib/labels";
import { marketTiles, type DocumentChip } from "@/lib/property-detail";

/**
 * Cards of /properties/[id], as in the design canvas. Rule (decision of
 * 8/11/2026): a value we do not have is not shown, and a card with nothing in
 * it is not rendered. The viewing time (סיור בנכס) has no source yet, so it
 * does not appear.
 */

const card = "rounded-2xl bg-card p-5 shadow-lg sm:p-6";

/**
 * "הגש הצעה" and "הרשם לסיור בנכס". The offer service and tour sign-up have no
 * flow yet, so these are inert placeholders, like the header sign-up pills.
 */
export function ActionButtons({ className = "" }: { className?: string }) {
  return (
    <div className={`grid grid-cols-2 gap-2 ${className}`.trim()}>
      <button type="button" title="בקרוב" data-placeholder="submit-offer" className={buttonClass("primary", "w-full px-2 whitespace-nowrap")}>
        <GavelIcon />
        הגש הצעה
      </button>
      <button type="button" title="בקרוב" data-placeholder="tour-signup" className={buttonClass("secondary", "w-full px-2 whitespace-nowrap")}>
        <CalendarCheckIcon />
        הרשם לסיור בנכס
      </button>
    </div>
  );
}

/** The side panel: prices, auction date, actions, and the receiver's details. */
export function PriceCard({ property }: { property: PropertyDetail }) {
  const mailto = mailtoHref(property.lawyer_email, `פנייה לגבי ${property.name ?? property.address}`);
  const tel = telHref(property.lawyer_phone);
  return (
    <section className={`${card} relative space-y-4`} aria-label="מחיר ופעולות">
      <SaveHeart id={property.id} className="top-5 ltr:right-5 rtl:left-5 sm:top-6 ltr:sm:right-6 rtl:sm:left-6" />
      <div>
        <p className="text-meta text-muted">מחיר מינימום למכרז</p>
        {property.min_price !== null ? (
          <p className="text-display tabular-nums text-foreground">{formatShekel(property.min_price)}</p>
        ) : (
          <p className="text-body-lg text-muted">לא פורסם מחיר מינימום</p>
        )}
      </div>
      {property.recommended_bid !== null ? (
        <div>
          <p className="flex items-center gap-1.5 text-meta text-muted">
            מחיר מומלץ
            <span className="inline-flex h-5 items-center rounded-full bg-tint px-2 text-micro text-title">הערכת כונס נדל״ן</span>
          </p>
          <p className="text-display tabular-nums text-primary">{formatShekel(property.recommended_bid)}</p>
        </div>
      ) : null}
      <div className="flex items-center gap-3 rounded-lg bg-secondary p-3">
        <CalendarIcon className="h-4.5 w-4.5 shrink-0 text-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-meta text-muted">מועד המכרז</p>
          <p className="text-body font-medium text-foreground">
            {property.auction_at ? formatDateTime(property.auction_at) : "טרם נקבע מועד"}
          </p>
        </div>
        <AuctionCountdownBadge days={property.days_to_auction} />
      </div>
      <div className="space-y-2">
        {/* On a phone the same two buttons are in MobileActionBar, pinned to the bottom. */}
        <div className="hidden md:block">
          <ActionButtons />
        </div>
        <FollowButton propertyId={property.id} />
        <p className="text-caption text-muted">עורך דין מטעמנו יכין ויגיש עבורך את מסמכי ההצעה לכונס הנכסים.</p>
      </div>
      <div className="space-y-1 border-t border-border pt-4">
        <p className="text-label text-muted">כונס הנכסים</p>
        <p className="text-h3 text-foreground">{property.law_firm}</p>
        {property.receiver ? <p className="text-meta text-muted">עו״ד {property.receiver.name}</p> : null}
        <div className="flex flex-col items-start gap-1 pt-1 text-body">
          {property.lawyer_email ? (
            mailto ? (
              <TrackedLink
                href={mailto}
                event="contact_email_click"
                propertyId={property.id}
                dir="ltr"
                className="text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {property.lawyer_email}
              </TrackedLink>
            ) : (
              <span dir="ltr">{property.lawyer_email}</span>
            )
          ) : null}
          {property.lawyer_phone ? (
            tel ? (
              <TrackedLink
                href={tel}
                event="contact_phone_click"
                propertyId={property.id}
                dir="ltr"
                className="text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {property.lawyer_phone}
              </TrackedLink>
            ) : (
              <span dir="ltr">{property.lawyer_phone}</span>
            )
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** Alert sign-up tile at the start of the similar-listings row. */
function SimilarAlertCard({ city }: { city: string }) {
  return (
    <div className={`${card} flex h-full flex-col gap-3 bg-tint shadow-none`}>
      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-card text-primary">
        <BellIcon className="h-5 w-5" />
      </span>
      <p className="text-h3 text-title">מכרזים חדשים ב{city}</p>
      <p className="text-body text-title">התראה במייל כשמתפרסם מכרז חדש באזור, לפני כולם.</p>
      <Link href="/alerts" className={`mt-auto ${buttonClass("primary", "w-full px-4")}`}>
        יצירת התראה
      </Link>
    </div>
  );
}

/**
 * Bottom of the page: the alert tile, then up to three similar listings as the
 * same product cards the feed uses. Phones get the compact list card.
 */
export function SimilarListingsSection({ city, listings }: { city: string; listings: readonly PropertyListItem[] }) {
  return (
    <section aria-labelledby="similar-heading" className="space-y-4">
      <h2 id="similar-heading" className="text-h1 text-title">
        נכסים דומים
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SimilarAlertCard city={city} />
        {listings.map((listing) => (
          <div key={listing.id} className="min-w-0">
            <div className="hidden sm:block">
              <PropertyCard property={listing} layout="cards" frame="feature" />
            </div>
            <div className="sm:hidden">
              <PropertyCard property={listing} layout="list" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Auction timeline and facts. The viewing step is left out until it is known. */
export function AuctionCard({ property }: { property: PropertyDetail }) {
  return (
    <section className={card} aria-labelledby="auction-heading">
      <h2 id="auction-heading" className="mb-4 text-h2 text-foreground">
        המכרז
      </h2>
      <ol className="mb-5 grid grid-cols-2 gap-4" aria-label="ציר זמן">
        <li className="space-y-2">
          <span className="flex items-center" aria-hidden>
            <span className="h-3 w-3 shrink-0 rounded-full bg-primary" />
            <span className="h-0.5 flex-1 bg-primary" />
          </span>
          <p className="text-meta text-muted">פורסם ונסרק</p>
          <p className="text-body font-medium text-foreground">{formatDate(property.scanned_at)}</p>
        </li>
        <li className="space-y-2">
          <span className="flex items-center" aria-hidden>
            <span className="h-3 w-3 shrink-0 rounded-full border-2 border-primary bg-card" />
          </span>
          <p className="text-meta text-muted">מועד המכרז</p>
          <p className="text-body font-medium text-foreground">
            {property.auction_at ? formatDateTime(property.auction_at) : "טרם נקבע מועד"}
          </p>
        </li>
      </ol>
      <dl>
        <div className="flex items-baseline justify-between gap-4 border-t border-border py-2.5">
          <dt className="text-meta text-muted">ימים למכרז</dt>
          <dd className="text-body font-medium text-foreground">{auctionCountdownLabel(property.days_to_auction)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-border py-2.5">
          <dt className="text-meta text-muted">סטטוס</dt>
          <dd className="text-body font-medium text-foreground">{propertyStatusLabel(property.status)}</dd>
        </div>
      </dl>
    </section>
  );
}

/** One chip per document type in a single scrolling row. Hidden when there are no documents. */
export function DocumentsCard({ chips, propertyId }: { chips: readonly DocumentChip[]; propertyId: string }) {
  if (chips.length === 0) return null;
  return (
    <section className={card} aria-labelledby="documents-heading">
      <h2 id="documents-heading" className="mb-3 text-h2 text-foreground">
        מסמכי המכרז
        <span className="ms-2 text-meta font-normal text-muted">
          {chips.length === 1 ? "מסמך אחד" : `${chips.length} מסמכים`}
        </span>
      </h2>
      <ul className="flex flex-nowrap gap-2 overflow-x-auto pb-1" aria-label="סוגי המסמכים">
          {chips.map((chip) => (
            <li key={chip.key} className="shrink-0">
              <TrackedLink
                href={chip.href}
                event="document_open"
                propertyId={propertyId}
                {...(chip.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-chip whitespace-nowrap text-foreground hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <FileIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
                {chip.label}
              </TrackedLink>
            </li>
          ))}
      </ul>
    </section>
  );
}

/** Market cards, the market comparison text, and the price rows. */
export function PricesCard({ property }: { property: PropertyDetail }) {
  const tiles = marketTiles(property);
  return (
    <section className={card} aria-labelledby="prices-heading">
      <h2 id="prices-heading" className="mb-4 text-h2 text-foreground">
        מחירים והשוואה לשוק
      </h2>
      {tiles.length > 0 ? (
        <ul className="mb-4 grid grid-cols-2 gap-3" aria-label="נתוני שוק">
          {tiles.map((tile) => (
            <li key={tile.label} className="flex flex-col gap-1 rounded-2xl border border-border p-4">
              <span className="text-meta text-muted">{tile.label}</span>
              <span className="text-h1 tabular-nums text-title">{tile.value}</span>
              <span className="text-caption text-muted">{tile.note}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {property.market_comparison ? (
        <p className="mb-4 rounded-lg bg-tint px-4 py-3 text-body text-title">{property.market_comparison}</p>
      ) : null}
      <dl>
        <div className="flex items-baseline justify-between gap-4 border-t border-border py-2.5">
          <dt className="text-meta text-muted">מחיר מינימום</dt>
          <dd className="text-body font-medium tabular-nums text-foreground">
            {property.min_price !== null ? formatShekel(property.min_price) : "לא פורסם"}
          </dd>
        </div>
        {property.recommended_bid !== null ? (
          <div className="flex items-baseline justify-between gap-4 border-t border-border py-2.5">
            <dt className="text-meta text-muted">מחיר מומלץ (הערכת כונס נדל״ן)</dt>
            <dd className="text-body font-medium tabular-nums text-foreground">{formatShekel(property.recommended_bid)}</dd>
          </div>
        ) : null}
      </dl>
      <p className="mt-3 text-caption text-muted">הסכומים כפי שפורסמו במכרז, ואינם שומת שמאי.</p>
    </section>
  );
}

/** Phone only: the two actions pinned to the bottom of the screen. The price card hides its copy below `md`. */
export function MobileActionBar() {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface px-4 pt-3 pb-sheet-safe shadow-lg md:hidden">
      <ActionButtons />
    </div>
  );
}
