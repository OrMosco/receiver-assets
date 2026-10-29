/**
 * Opening camera for /map: frame every property point, clear of the map's own
 * overlays, with no animation. Pure so it can be tested without mapbox-gl.
 */

/** A single point (or a tight cluster) stays at neighbourhood zoom instead of street level. */
export const MAP_FIT_MAX_ZOOM = 14;

/** md breakpoint (48rem). Narrower frames are phones. */
export const MAP_FIT_DESKTOP_MIN_WIDTH_PX = 768;

/** Air between the outermost point and an edge or overlay. */
export const MAP_FIT_MARGIN_MOBILE_PX = 32;
export const MAP_FIT_MARGIN_DESKTOP_PX = 56;

/**
 * Overlays inside the map frame, in screen pixels from that edge.
 * Top: the מפה/לוויין toggle (top-4 + h-9). Bottom: the band the property sheet
 * rests on (bottom-10), which also holds the Mapbox logo and attribution.
 * The site header is outside the frame (the map is the h-page band under it),
 * so it adds only its overlap, which is 0 until the page scrolls.
 */
export const MAP_TOGGLE_BOTTOM_PX = 16 + 36;
export const MAP_SHEET_BAND_PX = 40;

export type FitPadding = { top: number; bottom: number; left: number; right: number };

export type FitFrame = {
  width: number;
  height: number;
  /** Pixels of the sticky header that cover the top of the frame. */
  headerOverlap?: number;
  /** Pixels of an open bottom sheet that cover the bottom of the frame. */
  sheetOverlap?: number;
};

/** Smallest room left for the points themselves, so padding never swallows the map. */
const MIN_CONTENT_RATIO = 0.4;

export function fitPadding(frame: FitFrame): FitPadding {
  const desktop = frame.width >= MAP_FIT_DESKTOP_MIN_WIDTH_PX;
  const margin = desktop ? MAP_FIT_MARGIN_DESKTOP_PX : MAP_FIT_MARGIN_MOBILE_PX;
  const top = Math.max(0, frame.headerOverlap ?? 0) + MAP_TOGGLE_BOTTOM_PX + margin;
  const bottom = Math.max(MAP_SHEET_BAND_PX, frame.sheetOverlap ?? 0) + margin;
  const vertical = shrink(top, bottom, frame.height);
  const horizontal = shrink(margin, margin, frame.width);
  return { top: vertical.start, bottom: vertical.end, left: horizontal.start, right: horizontal.end };
}

/** Scales a pair of paddings down until at least MIN_CONTENT_RATIO of the length is left. */
function shrink(start: number, end: number, length: number): { start: number; end: number } {
  const budget = Math.max(0, length * (1 - MIN_CONTENT_RATIO));
  const total = start + end;
  if (total <= budget || total === 0) return { start, end };
  const scale = budget / total;
  return { start: Math.floor(start * scale), end: Math.floor(end * scale) };
}

export type LngLatPoint = { lng: number; lat: number };

/** [[west, south], [east, north]] around every point, or null when there are none. */
export function pointBounds(
  points: readonly LngLatPoint[],
): [[number, number], [number, number]] | null {
  if (points.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const { lng, lat } of points) {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  if (!Number.isFinite(west)) return null;
  return [
    [west, south],
    [east, north],
  ];
}
