"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type UIEvent } from "react";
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

/** How long each slide stays before the next one slides in. */
const AUTOPLAY_MS = 5000;

/**
 * Mobile-only banner above the filters: full width, one slide at a time,
 * advancing on its own and looping. Swiping works too (native scroll snap).
 * Autoplay stops for good once the viewer touches it or presses pause, and
 * never starts with reduced motion. It also waits while the banner is off
 * screen or the tab is hidden.
 */
export function HeroCarousel({ content }: { content: HeroContent }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [visible, setVisible] = useState(true);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);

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
  const count = slides.length;

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.5,
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const halted = stopped || reducedMotion;
  const playing = !halted && visible && count > 1;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const track = trackRef.current;
      if (!track) return;
      const next = (currentIndex(track) + 1) % count;
      scrollToSlide(track, next, "smooth");
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [playing, count]);

  function onScroll(event: UIEvent<HTMLDivElement>) {
    setActive(Math.min(count - 1, currentIndex(event.currentTarget)));
  }

  function goTo(index: number) {
    setStopped(true);
    if (trackRef.current) scrollToSlide(trackRef.current, index, "smooth");
  }

  return (
    <section
      ref={sectionRef}
      aria-roledescription="קרוסלה"
      aria-label="מידע מתחלף"
      className="relative -mx-4 sm:-mx-6 md:hidden"
    >
      <div
        ref={trackRef}
        onScroll={onScroll}
        onPointerDown={() => setStopped(true)}
        onFocus={() => setStopped(true)}
        aria-live={playing ? "off" : "polite"}
        className="scroll-touch flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain no-scrollbar"
      >
        {slides.map((slide, index) => (
          <div
            key={slide.key}
            role="group"
            aria-roledescription="שקופית"
            aria-label={`${index + 1} מתוך ${count}: ${slide.label}`}
            className="relative h-56 w-full shrink-0 snap-start snap-always overflow-hidden"
          >
            {slide.content}
          </div>
        ))}
      </div>

      {count > 1 ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-1 z-20 flex items-center justify-center">
          <div className="pointer-events-auto flex items-center">
            {slides.map((slide, index) => (
              <button
                key={slide.key}
                type="button"
                aria-label={`מעבר לשקופית ${index + 1}: ${slide.label}`}
                aria-current={index === active ? "true" : undefined}
                onClick={() => goTo(index)}
                className="flex h-6 w-8 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
              >
                <span
                  aria-hidden
                  className={`block h-1 rounded-full shadow-sm transition-all duration-300 motion-reduce:transition-none ${
                    index === active ? "w-6 bg-primary-foreground" : "w-4 bg-primary-foreground/45"
                  }`}
                />
              </button>
            ))}
            <button
              type="button"
              aria-label={halted ? "הפעלת החלפה אוטומטית" : "עצירת החלפה אוטומטית"}
              onClick={() => setStopped(!halted)}
              className="flex h-6 w-6 items-center justify-center rounded-full text-primary-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
            >
              {halted ? <PlayIcon /> : <PauseIcon />}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function prefersReducedMotion() {
  return window.matchMedia(reducedMotionQuery).matches;
}

/** Slide index from the scroll offset. RTL scrolls to negative offsets. */
function currentIndex(track: HTMLElement): number {
  const width = track.clientWidth || 1;
  return Math.max(0, Math.round(Math.abs(track.scrollLeft) / width));
}

/** Horizontal only, so autoplay never scrolls the page itself. */
function scrollToSlide(track: HTMLElement, index: number, behavior: ScrollBehavior) {
  const rtl = getComputedStyle(track).direction === "rtl";
  const left = index * track.clientWidth;
  track.scrollTo({ left: rtl ? -left : left, behavior });
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden>
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3 w-3 rtl:-scale-x-100" fill="currentColor" aria-hidden>
      <path d="M7 5v14l11-7z" />
    </svg>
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

      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 px-4 pt-4 pb-7 text-primary-foreground">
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
        <span className="pointer-events-none absolute bottom-0.5 start-2 max-w-2/5 truncate text-credit text-photo-credit edge-photo-credit">
          צילום: {photo.author}, ויקימדיה קומונס
        </span>
      ) : null}
    </div>
  );
}

function UpcomingSlide({ listings }: { listings: HeroListing[] }) {
  return (
    <div className="flex h-full flex-col gap-2 bg-title px-4 pt-4 pb-7 text-primary-foreground">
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
    <div className="flex h-full flex-col justify-between bg-primary px-5 pt-5 pb-8 text-primary-foreground">
      <div className="flex flex-col gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-foreground/15">
          <BellIcon />
        </span>
        <h2 className="text-h2">רוצים לשמוע ראשונים על נכס בעיר שלכם?</h2>
        <p className="text-body text-tint">עדכון במייל על נכס חדש באזור שלכם.</p>
      </div>
      <Link
        href="/alerts"
        className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg bg-card text-button text-title shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
      >
        להרשמה להתראות
      </Link>
    </div>
  );
}
