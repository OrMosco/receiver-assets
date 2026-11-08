import type { PhotoClassification, PropertyPhoto } from "@/lib/types";

/** Public Storage bucket that holds approved property photos (migration 017). */
export const PROPERTY_PHOTO_BUCKET = "property-images";

/** Hebrew label for a classification. Used when the photo has no `subject`. */
export const classificationLabels: Record<PhotoClassification, string> = {
  facade: "חזית הבניין",
  interior: "פנים הנכס",
  view: "נוף מהנכס",
  plan: "תוכנית הנכס",
  map: "מפת מיקום",
  junk: "תמונת הנכס",
};

type SortablePhoto = Pick<PropertyPhoto, "id" | "is_cover" | "sort_order" | "published_at">;

/**
 * Same order as the Supabase query: cover first, then `sort_order` with nulls
 * last, then `published_at`, then `id`, so equal rows never swap between renders.
 */
export function comparePhotos(left: SortablePhoto, right: SortablePhoto): number {
  if (left.is_cover !== right.is_cover) return left.is_cover ? -1 : 1;
  if (left.sort_order !== right.sort_order) {
    if (left.sort_order === null) return 1;
    if (right.sort_order === null) return -1;
    return left.sort_order - right.sort_order;
  }
  const leftTime = Date.parse(left.published_at);
  const rightTime = Date.parse(right.published_at);
  if (leftTime !== rightTime) {
    if (Number.isNaN(leftTime)) return 1;
    if (Number.isNaN(rightTime)) return -1;
    return leftTime - rightTime;
  }
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

export function sortPhotos<T extends SortablePhoto>(photos: readonly T[]): T[] {
  return [...photos].sort(comparePhotos);
}

/**
 * `${supabaseUrl}/storage/v1/object/public/property-images/${public_path}`.
 * Each path segment is encoded; a trailing slash on the project URL is dropped.
 */
export function publicPhotoUrl(supabaseUrl: string, publicPath: string): string {
  const base = supabaseUrl.trim().replace(/\/+$/, "");
  const path = publicPath
    .split("/")
    .filter((segment) => segment.length > 0)
    .map(encodeURIComponent)
    .join("/");
  return `${base}/storage/v1/object/public/${PROPERTY_PHOTO_BUCKET}/${path}`;
}

/** "סלון" when there is a subject, otherwise the classification in Hebrew. */
export function photoLabel(photo: Pick<PropertyPhoto, "subject" | "classification">): string {
  const subject = photo.subject?.trim();
  return subject ? subject : classificationLabels[photo.classification];
}

/** e.g. "סלון — דירת 4 חדרים ברחוב הרצל, תמונה 2 מתוך 12". `index` is zero-based. */
export function photoAlt(
  photo: Pick<PropertyPhoto, "subject" | "classification">,
  propertyTitle: string,
  index: number,
  total: number,
): string {
  const title = propertyTitle.trim();
  const label = photoLabel(photo);
  const head = title ? `${label} — ${title}` : label;
  return total > 1 ? `${head}, ${photoPositionLabel(index, total)}` : head;
}

/** "תמונה 3 מתוך 12". `index` is zero-based. */
export function photoPositionLabel(index: number, total: number): string {
  return `תמונה ${index + 1} מתוך ${total}`;
}

/** "3 / 12". Render inside `dir="ltr"` so the numbers keep their order in RTL. */
export function photoCounter(index: number, total: number): string {
  return `${index + 1} / ${total}`;
}

/** Moves `delta` steps from `current`. Clamps at both ends, or wraps when `wrap` is set. */
export function stepIndex(current: number, total: number, delta: number, wrap = false): number {
  if (total <= 0) return 0;
  const next = current + delta;
  if (wrap) return ((next % total) + total) % total;
  return Math.min(Math.max(next, 0), total - 1);
}

export type TextDirection = "rtl" | "ltr";

/**
 * Arrow key to a step in the photo order. In RTL the next photo sits to the
 * left, so ArrowLeft is +1 and ArrowRight is -1. LTR is the mirror image.
 * Home and End are handled by the caller. Anything else is 0.
 */
export function arrowKeyDelta(key: string, dir: TextDirection): -1 | 0 | 1 {
  if (key === "ArrowLeft") return dir === "rtl" ? 1 : -1;
  if (key === "ArrowRight") return dir === "rtl" ? -1 : 1;
  return 0;
}

/** The page direction from `<html dir>`. Read at event time, never during render. */
export function pageDirection(): TextDirection {
  if (typeof document === "undefined") return "rtl";
  return document.documentElement.dir === "ltr" ? "ltr" : "rtl";
}

/** Plans and maps are drawings, so they are shown whole. Photos fill the frame. */
export function photoFit(photo: Pick<PropertyPhoto, "classification">): "contain" | "cover" {
  return photo.classification === "plan" || photo.classification === "map" ? "contain" : "cover";
}

/** Minimum horizontal travel, in CSS pixels, before a touch counts as a swipe. */
export const SWIPE_THRESHOLD_PX = 40;

/**
 * Horizontal swipe distance (end x minus start x) to a step. In RTL the next
 * photo comes in from the left, so dragging the finger right (dx > 0) is next.
 */
export function swipeDelta(dx: number, dir: TextDirection, threshold = SWIPE_THRESHOLD_PX): -1 | 0 | 1 {
  if (Math.abs(dx) < threshold) return 0;
  const towardRight = dx > 0;
  if (dir === "rtl") return towardRight ? 1 : -1;
  return towardRight ? -1 : 1;
}

/** Photo counts per property id, from one list of `property_id` values. */
export function countByProperty(rows: readonly { property_id: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) counts[row.property_id] = (counts[row.property_id] ?? 0) + 1;
  return counts;
}

/** Desktop gallery: one large tile and up to four small ones, as in the design canvas. */
export const GALLERY_TILE_COUNT = 5;

/**
 * Grid placement for small tile `position` (0-based) when `smallCount` small
 * tiles sit beside the large one in a 4-column, 2-row grid. Four fill a 2×2
 * block; fewer stretch so the block never has holes.
 */
export function galleryTileClass(smallCount: number, position: number): string {
  if (smallCount <= 1) return "col-span-2 row-span-2";
  if (smallCount === 2) return "col-span-2";
  if (smallCount === 3) return position === 2 ? "col-span-2" : "";
  return "";
}

/** "כל 8 התמונות" on the last small tile when there are more photos than tiles. */
export function morePhotosLabel(total: number): string | null {
  return total > GALLERY_TILE_COUNT ? `כל ${total} התמונות` : null;
}
