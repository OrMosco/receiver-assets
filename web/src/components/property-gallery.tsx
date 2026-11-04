"use client";

import Image from "next/image";
import { useRef, useState, type KeyboardEvent, type UIEvent } from "react";
import { Button } from "@/components/button";
import { ChevronIcon } from "@/components/icons";
import { PropertyLightbox } from "@/components/property-lightbox";
import {
  arrowKeyDelta,
  pageDirection,
  photoAlt,
  photoCounter,
  photoFit,
  photoPositionLabel,
  stepIndex,
} from "@/lib/photos";
import type { PropertyPhoto } from "@/lib/types";

/** Frame width: full width on a phone, the article column (max 72rem of content) on desktop. */
const FRAME_SIZES = "(min-width: 1280px) 72rem, 100vw";

/**
 * Property page gallery. Phones get a scroll-snap strip with a "3 / 12"
 * counter; from `md` a main photo with a thumbnail row. Either one opens the
 * fullscreen lightbox. Only the first photo loads eagerly; the rest are lazy.
 * The caller renders the single-image fallback when `photos` is empty.
 */
export function PropertyGallery({ photos, title }: { photos: readonly PropertyPhoto[]; title: string }) {
  const [index, setIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const trackRef = useRef<HTMLUListElement>(null);
  const total = photos.length;
  const current = photos[Math.min(index, total - 1)];
  if (!current) return null;
  const multiple = total > 1;

  function select(next: number) {
    setIndex(stepIndex(next, total, 0));
  }

  function openLightbox(at: number) {
    select(at);
    setLightboxOpen(true);
  }

  function closeLightbox() {
    setLightboxOpen(false);
    // Bring the phone strip to the photo the lightbox ended on.
    const track = trackRef.current;
    if (track && track.offsetParent !== null) scrollToSlide(track, index);
  }

  function onTrackScroll(event: UIEvent<HTMLUListElement>) {
    const track = event.currentTarget;
    const width = track.clientWidth || 1;
    // RTL scrolls to negative offsets.
    setIndex(stepIndex(Math.round(Math.abs(track.scrollLeft) / width), total, 0));
  }

  function onDesktopKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!multiple) return;
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      select(event.key === "Home" ? 0 : total - 1);
      return;
    }
    const delta = arrowKeyDelta(event.key, pageDirection());
    if (delta !== 0) {
      event.preventDefault();
      select(index + delta);
    }
  }

  return (
    <section aria-label={`תמונות הנכס, ${total} תמונות`}>
      {/* Phone: swipe strip. */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-tint md:hidden">
        <ul
          ref={trackRef}
          onScroll={onTrackScroll}
          aria-roledescription="קרוסלה"
          aria-label="תמונות הנכס"
          className="no-scrollbar flex h-56 snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-smooth sm:h-80 motion-reduce:scroll-auto"
        >
          {photos.map((photo, i) => (
            <li
              key={photo.id}
              aria-roledescription="שקופית"
              aria-label={photoPositionLabel(i, total)}
              className="relative h-full w-full shrink-0 snap-center snap-always"
            >
              <button
                type="button"
                onClick={() => openLightbox(i)}
                aria-label={`הגדלה: ${photoAlt(photo, title, i, total)}`}
                className="absolute inset-0 block w-full cursor-zoom-in border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <Image
                  src={photo.src}
                  alt={photoAlt(photo, title, i, total)}
                  fill
                  sizes={FRAME_SIZES}
                  {...firstPhotoPriority(i)}
                  className={photoFit(photo) === "contain" ? "object-contain" : "object-cover"}
                />
              </button>
            </li>
          ))}
        </ul>
        {multiple ? (
          <PhotoCounter index={index} total={total} />
        ) : null}
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {multiple ? photoPositionLabel(index, total) : ""}
        </p>
      </div>

      {/* Desktop: main photo and thumbnails. */}
      <div
        className="hidden md:block"
        role="group"
        aria-roledescription="גלריה"
        aria-label="תמונות הנכס"
        onKeyDown={onDesktopKeyDown}
      >
        <div className="relative h-112 overflow-hidden rounded-2xl border border-border bg-tint">
          <button
            type="button"
            onClick={() => openLightbox(index)}
            aria-label={`הגדלה: ${photoAlt(current, title, index, total)}`}
            className="absolute inset-0 block w-full cursor-zoom-in border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <Image
              key={current.id}
              src={current.src}
              alt={photoAlt(current, title, index, total)}
              fill
              sizes={FRAME_SIZES}
              {...firstPhotoPriority(index)}
              className={photoFit(current) === "contain" ? "object-contain" : "object-cover"}
            />
          </button>
          {multiple ? (
            <>
              <Button
                variant="secondary"
                className="absolute top-1/2 start-3 z-10 w-9 -translate-y-1/2 px-0 shadow"
                aria-label="התמונה הקודמת"
                disabled={index === 0}
                onClick={() => select(index - 1)}
              >
                <ChevronIcon className="h-4 w-4 ltr:-scale-x-100" />
              </Button>
              <Button
                variant="secondary"
                className="absolute top-1/2 end-3 z-10 w-9 -translate-y-1/2 px-0 shadow"
                aria-label="התמונה הבאה"
                disabled={index === total - 1}
                onClick={() => select(index + 1)}
              >
                <ChevronIcon className="h-4 w-4 rtl:-scale-x-100" />
              </Button>
              <PhotoCounter index={index} total={total} />
            </>
          ) : null}
        </div>
        {multiple ? (
          <ul className="no-scrollbar mt-3 flex gap-2 overflow-x-auto p-1" aria-label="תמונות ממוזערות">
            {photos.map((photo, i) => (
              <li key={photo.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => select(i)}
                  aria-current={i === index ? "true" : undefined}
                  aria-label={photoAlt(photo, title, i, total)}
                  className={`relative block h-16 w-24 overflow-hidden rounded-lg border-2 bg-tint p-0 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${
                    i === index ? "border-primary" : "border-transparent opacity-70 hover:opacity-100"
                  }`}
                >
                  <Image src={photo.src} alt="" fill sizes="96px" className="object-cover" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {multiple ? photoPositionLabel(index, total) : ""}
        </p>
      </div>

      <PropertyLightbox
        photos={photos}
        title={title}
        index={index}
        open={lightboxOpen}
        onIndexChange={select}
        onClose={closeLightbox}
      />
    </section>
  );
}

/**
 * The first photo is the LCP image on both layouts, so it loads eagerly at high
 * priority (Next 16 deprecates `priority`; its docs prefer this to `preload`).
 * Both copies share `src` and `sizes`, so the browser fetches it once. Every
 * other photo keeps next/image's default lazy loading.
 */
function firstPhotoPriority(index: number): { loading?: "eager"; fetchPriority?: "high" } {
  return index === 0 ? { loading: "eager", fetchPriority: "high" } : {};
}

/**
 * "3 / 12" on the photo, at the end edge. `dir="ltr"` sits on the inner span
 * so the numbers keep their order without flipping the `ltr:`/`rtl:` offsets.
 */
function PhotoCounter({ index, total }: { index: number; total: number }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute bottom-3 z-10 inline-flex h-6 items-center rounded-lg bg-title/80 px-2.5 text-badge tabular-nums text-primary-foreground ltr:right-3 rtl:left-3"
    >
      <span dir="ltr">{photoCounter(index, total)}</span>
    </span>
  );
}

/** Horizontal only, so the page itself never scrolls. */
function scrollToSlide(track: HTMLElement, index: number) {
  const rtl = getComputedStyle(track).direction === "rtl";
  const left = index * track.clientWidth;
  track.scrollTo({ left: rtl ? -left : left, behavior: "instant" });
}
