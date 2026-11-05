type Xy = [number, number];

export interface PlanarPoint {
  x: number;
  y: number;
}

interface RingPart {
  area: number;
  cx: number;
  cy: number;
}

/**
 * Area-weighted centroid of a GeoJSON Polygon or MultiPolygon in the geometry's own plane.
 * Holes use signed area, so they pull the centroid off the removed part.
 * The ring itself is not returned.
 */
export function geometryCentroid(geometry: unknown): PlanarPoint | null {
  const polygons = polygonsOf(geometry);
  if (!polygons) return null;

  let area = 0;
  let cx = 0;
  let cy = 0;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      const part = signedRing(ring);
      if (!part) continue;
      area += part.area;
      cx += part.cx * part.area;
      cy += part.cy * part.area;
    }
  }
  if (area === 0 || !Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  return { x: cx / area, y: cy / area };
}

function polygonsOf(geometry: unknown): Xy[][][] | null {
  if (!geometry || typeof geometry !== 'object') return null;
  const record = geometry as { type?: unknown; coordinates?: unknown };
  if (record.type === 'Polygon' && Array.isArray(record.coordinates)) {
    return [record.coordinates as Xy[][]];
  }
  if (record.type === 'MultiPolygon' && Array.isArray(record.coordinates)) {
    return record.coordinates as Xy[][][];
  }
  return null;
}

function signedRing(ring: unknown): RingPart | null {
  if (!Array.isArray(ring)) return null;
  const points: Xy[] = [];
  for (const pair of ring) {
    if (!Array.isArray(pair) || pair.length < 2) return null;
    const x = pair[0];
    const y = pair[1];
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
      return null;
    }
    points.push([x, y]);
  }
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first && last && first[0] === last[0] && first[1] === last[1]) points.pop();
  }
  if (points.length < 3) return null;

  let twice = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    if (!current || !next) return null;
    const cross = current[0] * next[1] - next[0] * current[1];
    twice += cross;
    cx += (current[0] + next[0]) * cross;
    cy += (current[1] + next[1]) * cross;
  }
  if (twice === 0) return null;
  const area = twice / 2;
  return { area, cx: cx / (3 * twice), cy: cy / (3 * twice) };
}

/**
 * True when the planar point is inside a GeoJSON Polygon or MultiPolygon:
 * inside an outer ring and outside that polygon's holes (even-odd rule).
 */
export function geometryContains(geometry: unknown, x: number, y: number): boolean {
  const polygons = polygonsOf(geometry);
  if (!polygons) return false;
  return polygons.some((polygon) => {
    const [outer, ...holes] = polygon;
    if (!outer || !ringContains(outer, x, y)) return false;
    return !holes.some((hole) => ringContains(hole, x, y));
  });
}

function ringContains(ring: Xy[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i] as Xy;
    const [xj, yj] = ring[j] as Xy;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
