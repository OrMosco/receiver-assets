"use client";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type UIEvent } from "react";
import mobileBanner from "@/assets/mobile-home-banner.webp";
import receiverGuideCover from "@/assets/receiver-newspaper-guide.webp";
import receiverRisksCover from "@/assets/receiver-risks-guide.webp";
import { AuctionCountdownBadge } from "@/components/days-left-badge";
import { formatShekel } from "@/lib/format";
import type { HeroListing } from "@/lib/hero";
import { propertyTypeLabel } from "@/lib/labels";
import { receiverNoticeGuide, receiverRisksGuide, type ReceiverGuide } from "@/lib/receiver-notice-guide";

type Slide = { key: string; label: string; content: ReactNode };

/** How long each slide stays before the next one slides in. */
const AUTOPLAY_MS = 5000;

/**
 * Mobile home banner above the chips. The brand and deadline slides come first;
 * the editorial guides follow. All slides share the same ratio.
 * Autoplay loops, stops after a touch or pause, and never starts with reduced
 * motion or while the banner is off screen.
 */
export function HeroCarousel({ nearest }: { nearest: HeroListing[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [visible, setVisible] = useState(true);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);

  const slides: Slide[] = [
    { key: "brand", label: "המותג", content: <BrandSlide /> },
    { key: "nearest", label: "המועד הקרוב", content: <NearestSlide listings={nearest} /> },
    { key: "receiver-guide", label: "מדריך לקריאת מודעת כינוס", content: <GuideSlide guide={receiverNoticeGuide} cover={receiverGuideCover} /> },
    { key: "receiver-risks", label: "סיכונים ברכישה מכונס", content: <GuideSlide guide={receiverRisksGuide} cover={receiverRisksCover} /> },
  ];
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
            className="relative aspect-mobile-banner w-full shrink-0 snap-start snap-always overflow-hidden"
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

const MOBILE_BANNER_ALT =
  "קו רקיע עירוני תחת שמיים כחולים. נכסים מכונס נכסים. הזדמנויות אמיתיות. נדל״ן ישראלי במחירים משתלמים.";

function BrandSlide() {
  return (
    <>
      <h1 className="sr-only">נכסים מכונס נכסים. הזדמנויות אמיתיות.</h1>
      <Image
        src={mobileBanner}
        alt={MOBILE_BANNER_ALT}
        fill
        sizes="(min-width: 48rem) 1px, 100vw"
        quality={85}
        priority
        className="object-contain"
      />
    </>
  );
}

function NearestSlide({ listings }: { listings: HeroListing[] }) {
  return (
    <div className="flex h-full flex-col justify-center gap-2 bg-gradient-to-l from-title to-primary px-5 pb-8 text-primary-foreground">
      <h2 className="text-h3 text-primary-foreground">המועד הקרוב</h2>
      {listings.length === 0 ? (
        <p className="text-body">אין כרגע מועד קרוב.</p>
      ) : (
        <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto">
          {listings.map((listing) => (
            <li key={listing.id}>
              <NearestRow listing={listing} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NearestRow({ listing }: { listing: HeroListing }) {
  const price = listing.min_price !== null ? formatShekel(listing.min_price) : null;
  const facts = [propertyTypeLabel(listing.property_type), price].filter(Boolean).join(" · ");
  return (
    <Link
      href={`/properties/${listing.id}`}
      className="flex items-center justify-between gap-2 rounded-lg bg-primary-foreground/15 px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
    >
      <span className="min-w-0">
        <span className="block truncate text-body font-semibold">{listing.city}</span>
        <span className="block truncate text-meta text-primary-foreground">{listing.address}</span>
        {facts ? <span className="block truncate text-meta text-primary-foreground">{facts}</span> : null}
      </span>
      <AuctionCountdownBadge days={listing.days_to_auction} className="shrink-0" />
    </Link>
  );
}

function GuideSlide({ guide, cover }: { guide: ReceiverGuide; cover: StaticImageData }) {
  return (
    <Link
      href={guide.href}
      className="absolute inset-0 isolate flex flex-col items-start justify-end gap-2 bg-title px-5 pb-10 pt-4 text-primary-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-foreground sm:px-6"
    >
      <Image
        src={cover}
        alt=""
        fill
        sizes="(min-width: 48rem) 1px, 100vw"
        className="-z-20 object-cover object-left"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-title via-title/80 to-transparent"
      />
      <span className="rounded-lg border border-primary-foreground/35 bg-title px-3 py-1 text-badge">
        {guide.kicker}
      </span>
      <h2 className="max-w-xs text-display text-primary-foreground">
        {guide.title}
      </h2>
      <span className="mt-1 inline-flex items-center gap-2 text-button text-primary-foreground underline underline-offset-4">
        לקריאת הכתבה <span aria-hidden>←</span>
      </span>
    </Link>
  );
}
