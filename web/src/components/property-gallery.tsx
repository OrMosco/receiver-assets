"use client";

import Image from "next/image";
import { useRef, useState, type ReactNode, type UIEvent } from "react";
import { CameraIcon } from "@/components/icons";
import { PropertyLightbox } from "@/components/property-lightbox";
import { SaveHeart } from "@/components/save-heart";
import {
  GALLERY_TILE_COUNT,
  galleryTileClass,
  morePhotosLabel,
  photoAlt,
  photoCounter,
  photoFit,
  photoLabel,
  photoPositionLabel,
  stepIndex,
} from "@/lib/photos";
import type { PropertyPhoto } from "@/lib/types";

/** Frame width: full width on a phone, the article column (max 72rem of content) on desktop. */
const FRAME_SIZES = "(min-width: 1280px) 72rem, 100vw";
/** The large desktop tile is half the article column; a small tile is a quarter. */
const LARGE_TILE_SIZES = "(min-width: 1280px) 36rem, (min-width: 768px) 50vw, 100vw";
const SMALL_TILE_SIZES = "(min-width: 1280px) 18rem, 25vw";

/**
 * Property page gallery, as in the design canvas. Phones get a scroll-snap
 * strip with a "3 / 12" counter. From `md`, one large photo and up to four
 * small ones in a grid, each labelled with what it shows; the last small tile
 * reads "כל N התמונות" when there are more. Every tile opens the fullscreen
 * lightbox, which handles arrows and swipes. `badge` (the auction countdown)
 * and the save heart sit on the first photo. Only the first photo loads
 * eagerly. The caller renders the single-image fallback when `photos` is empty.
 */
export function PropertyGallery({
  photos,
  title,
  propertyId,
  badge,
}: {
  photos: readonly PropertyPhoto[];
  title: string;
  /** Shows the save heart when set. */
  propertyId?: string;
  badge?: ReactNode;
}) {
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

  const [first, ...rest] = photos;
  const small = rest.slice(0, GALLERY_TILE_COUNT - 1);
  const more = morePhotosLabel(total);
  const overlays = (
    <>
      {badge ? <div className="pointer-events-none absolute top-4 z-20 ltr:left-4 rtl:right-4">{badge}</div> : null}
      {propertyId ? <SaveHeart id={propertyId} /> : null}
    </>
  );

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
        {overlays}
        {multiple ? (
          <PhotoCounter index={index} total={total} />
        ) : null}
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {multiple ? photoPositionLabel(index, total) : ""}
        </p>
      </div>

      {/* Desktop: one large photo and up to four small ones. */}
      <div className="relative hidden md:block">
        <ul className="grid h-112 grid-cols-4 grid-rows-2 gap-2 overflow-hidden rounded-2xl" aria-label="תמונות הנכס">
          <li className={small.length === 0 ? "relative col-span-4 row-span-2" : "relative col-span-2 row-span-2"}>
            <GalleryTile photo={first} title={title} index={0} total={total} sizes={LARGE_TILE_SIZES} onOpen={openLightbox} />
          </li>
          {small.map((photo, position) => {
            const at = position + 1;
            const showMore = more !== null && position === small.length - 1;
            return (
              <li key={photo.id} className={`relative ${galleryTileClass(small.length, position)}`}>
                <GalleryTile
                  photo={photo}
                  title={title}
                  index={at}
                  total={total}
                  sizes={SMALL_TILE_SIZES}
                  onOpen={openLightbox}
                  more={showMore ? more : null}
                />
              </li>
            );
          })}
        </ul>
        {overlays}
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

/** One desktop tile: the photo, its label, and (on the last tile) the "all photos" cover. */
function GalleryTile({
  photo,
  title,
  index,
  total,
  sizes,
  onOpen,
  more = null,
}: {
  photo: PropertyPhoto;
  title: string;
  index: number;
  total: number;
  sizes: string;
  onOpen: (index: number) => void;
  more?: string | null;
}) {
  // Under the "all photos" cover the tile is a backdrop, so it always fills.
  const contain = !more && photoFit(photo) === "contain";
  return (
    <button
      type="button"
      onClick={() => onOpen(index)}
      aria-label={more ? `הצגת ${more}` : `הגדלה: ${photoAlt(photo, title, index, total)}`}
      className={`group absolute inset-0 block w-full cursor-zoom-in overflow-hidden border-0 p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${contain ? "bg-card" : "bg-tint"}`}
    >
      <Image
        src={photo.src}
        alt={photoAlt(photo, title, index, total)}
        fill
        sizes={sizes}
        {...firstPhotoPriority(index)}
        className={`${contain ? "object-contain" : "object-cover"} transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100`}
      />
      {more ? (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-title/55 text-button text-primary-foreground">
          <CameraIcon className="h-6 w-6" />
          {more}
        </span>
      ) : (
        <span className="pointer-events-none absolute bottom-3 inline-flex h-6 items-center rounded-lg bg-title/80 px-2 text-badge text-primary-foreground ltr:left-3 rtl:right-3">
          {photoLabel(photo)}
        </span>
      )}
    </button>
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
