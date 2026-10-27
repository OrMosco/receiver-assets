"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type ReactNode, type UIEvent } from "react";
import { AuctionCountdownBadge } from "@/components/days-left-badge";
import { BellIcon, BuildingIcon } from "@/components/icons";
import { cityImage } from "@/lib/city-images";
import { formatShekel } from "@/lib/format";
import type { HeroContent, HeroListing } from "@/lib/hero";
import { propertyTypeLabel } from "@/lib/labels";

const illustrativeLabel = "תמונה להמחשה של האזור";

const dayMonth = new Intl.DateTimeFormat("he-IL", {
  timeZone: "Asia/Jerusalem",
  day: "numeric",
  month: "numeric",
});

type Slide = { key: string; label: string; content: ReactNode };

/**
 * Mobile-only strip above the filters. Swipe with native scroll snapping;
 * the dots follow the scroll and jump to a slide. No autoplay.
 */
export function HeroCarousel({ content }: { content: HeroContent }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const slides: Slide[] = [];
  if (content.spotlight) {
    slides.push({
      key: "spotlight",
      label: "המועד הקרוב ביותר",
      content: <SpotlightSlide listing={content.spotlight} />,
    });
  }
  if (content.upcoming.length > 0) {
    slides.push({
      key: "upcoming",
      label: "המועדים הקרובים",
      content: <UpcomingSlide listings={content.upcoming} />,
    });
  }
  slides.push({ key: "alerts", label: "התראות", content: <AlertsSlide /> });

  function onScroll(event: UIEvent<HTMLDivElement>) {
    const track = event.currentTarget;
    const first = track.children[0] as HTMLElement | undefined;
    if (!first) return;
    const step = first.offsetWidth + 12;
    const index = Math.round(Math.abs(track.scrollLeft) / step);
    setActive(Math.max(0, Math.min(slides.length - 1, index)));
  }

  function goTo(index: number) {
    const target = trackRef.current?.children[index] as HTMLElement | undefined;
    target?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    setActive(index);
  }

  return (
    <section aria-roledescription="קרוסלה" aria-label="מידע מתחלף" className="-mx-4 pt-3 pb-1 sm:-mx-6 md:hidden">
      <div
        ref={trackRef}
        onScroll={onScroll}
        className="scroll-touch flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 no-scrollbar sm:scroll-px-6 sm:px-6"
      >
        {slides.map((slide, index) => (
          <div
            key={slide.key}
            role="group"
            aria-roledescription="שקופית"
            aria-label={`${index + 1} מתוך ${slides.length}: ${slide.label}`}
            className="relative h-56 w-11/12 shrink-0 snap-center overflow-hidden rounded-2xl"
          >
            {slide.content}
          </div>
        ))}
      </div>
      {slides.length > 1 ? (
        <div className="mt-1 flex justify-center">
          {slides.map((slide, index) => (
            <button
              key={slide.key}
              type="button"
              aria-label={`מעבר לשקופית ${index + 1}: ${slide.label}`}
              aria-current={index === active ? "true" : undefined}
              onClick={() => goTo(index)}
              className="flex h-7 w-7 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                aria-hidden
                className={`block h-2 rounded-full transition-all motion-reduce:transition-none ${
                  index === active ? "w-5 bg-primary" : "w-2 bg-border"
                }`}
              />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function SpotlightSlide({ listing }: { listing: HeroListing }) {
  const photo = listing.image_url ? null : cityImage(listing.city);
  const illustrative = photo !== null || listing.image_is_illustrative;
  const facts = [
    propertyTypeLabel(listing.property_type),
    listing.min_price !== null ? `מינימום ${formatShekel(listing.min_price)}` : null,
    listing.gush !== null ? `גוש ${listing.gush}` : null,
  ].filter(Boolean);

  return (
    <div className="absolute inset-0 bg-media-gradient">
      {listing.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- listing photos are remote and optional, same as the feed cards.
        <img
          src={listing.image_url}
          alt={illustrative ? `${listing.city}. ${illustrativeLabel}` : listing.city}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : photo ? (
        <Image
          src={photo.src}
          alt={`${listing.city}. ${illustrativeLabel}`}
          fill
          sizes="92vw"
          className="object-cover"
          priority
        />
      ) : (
        <div className="absolute inset-0 flex items-start justify-center pt-8 text-primary-foreground" aria-hidden>
          <BuildingIcon className="h-12 w-12" />
        </div>
      )}
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-foreground/85 via-foreground/35 to-transparent" />

      <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
        <span className="rounded-full bg-title px-2.5 py-0.5 text-badge text-primary-foreground">המועד הקרוב</span>
        {illustrative ? (
          <span className="truncate rounded-full bg-foreground/55 px-2 py-0.5 text-micro text-primary-foreground">
            {illustrativeLabel}
          </span>
        ) : null}
      </div>

      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 p-4 text-primary-foreground">
        <AuctionCountdownBadge days={listing.days_to_auction} className="self-start" />
        <h2 className="truncate text-h1">{listing.city}</h2>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-body font-medium">{listing.address}</p>
            <p className="truncate text-meta text-tint">{facts.join(" · ")}</p>
          </div>
          <Link
            href={`/properties/${listing.id}`}
            className="relative z-10 inline-flex h-9 shrink-0 items-center rounded-lg bg-card px-4 text-button text-title focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            לפרטים
          </Link>
        </div>
      </div>

      {photo ? (
        <span className="pointer-events-none absolute bottom-0.5 start-2 max-w-11/12 truncate text-credit text-photo-credit edge-photo-credit">
          צילום: {photo.author}, ויקימדיה קומונס
        </span>
      ) : null}
    </div>
  );
}

function UpcomingSlide({ listings }: { listings: HeroListing[] }) {
  return (
    <div className="flex h-full flex-col gap-2 bg-title p-4 text-primary-foreground">
      <div className="flex items-baseline justify-between">
        <h2 className="text-h2">המועדים הקרובים</h2>
        <span className="text-caption text-tint">להגשת הצעות</span>
      </div>
      <ul className="flex flex-col gap-2">
        {listings.map((listing) => (
          <li key={listing.id}>
            <Link
              href={`/properties/${listing.id}`}
              className="flex h-12 items-center justify-between gap-2 rounded-xl bg-primary-foreground/10 px-3 hover:bg-primary-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
            >
              <span className="truncate text-body font-semibold">
                {listing.city} · {listing.address}
              </span>
              <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-badge text-foreground">
                {listing.auction_at ? dayMonth.format(new Date(listing.auction_at)) : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AlertsSlide() {
  return (
    <div className="flex h-full flex-col justify-between bg-tint p-5">
      <div className="flex flex-col gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-card text-primary">
          <BellIcon />
        </span>
        <h2 className="text-h2 text-title">רוצים לשמוע ראשונים על נכס בעיר שלכם?</h2>
        <p className="text-body text-muted">עדכון במייל על נכס חדש באזור שלכם.</p>
      </div>
      <Link
        href="/alerts"
        className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg bg-primary text-button text-primary-foreground shadow hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        להרשמה להתראות
      </Link>
    </div>
  );
}
