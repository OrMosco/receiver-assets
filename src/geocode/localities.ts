import { readFile } from 'node:fs/promises';
import { normalizePlaceName, placeNamesMatch } from './names.ts';

/**
 * Local locality boundaries, used to check that an address point is inside the
 * listing's city. Built once by `npm run geocode:localities` and read from disk,
 * so the city check never calls a paid or rate-limited service.
 *
 * Coordinates are WGS84 [lng, lat]. Each polygon is an outer ring followed by
 * its holes, as in GeoJSON.
 */
export type Ring = [number, number][];
export type Polygon = Ring[];
export type Bbox = [number, number, number, number];

export type Locality = {
  name: string;
  names: string[];
  bbox: Bbox;
  polygons: Polygon[];
};

export type LocalityFile = {
  source: string;
  generated_at: string;
  localities: Locality[];
};

export const DEFAULT_LOCALITIES_PATH = 'data/locality-boundaries.json';

/** Null when the file does not exist. Throws when it exists and is malformed. */
export async function loadLocalities(path: string): Promise<Locality[] | null> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  return parseLocalityFile(JSON.parse(text) as unknown).localities;
}

export function parseLocalityFile(body: unknown): LocalityFile {
  if (!body || typeof body !== 'object') throw new Error('locality file: not an object');
  const record = body as Partial<LocalityFile>;
  if (!Array.isArray(record.localities)) throw new Error('locality file: localities is not an array');
  const localities = record.localities.map((entry, index) => parseLocality(entry, index));
  return {
    source: typeof record.source === 'string' ? record.source : '',
    generated_at: typeof record.generated_at === 'string' ? record.generated_at : '',
    localities,
  };
}

function parseLocality(entry: unknown, index: number): Locality {
  const fail = (why: string) => new Error(`locality file: entry ${index} ${why}`);
  if (!entry || typeof entry !== 'object') throw fail('is not an object');
  const record = entry as Partial<Locality>;
  if (typeof record.name !== 'string' || !record.name.trim()) throw fail('has no name');
  if (!Array.isArray(record.polygons) || record.polygons.length === 0) throw fail('has no polygons');
  for (const polygon of record.polygons) {
    if (!Array.isArray(polygon) || polygon.length === 0) throw fail('has an empty polygon');
    for (const ring of polygon) {
      if (!Array.isArray(ring) || ring.length < 4 || !ring.every(isPosition)) throw fail('has an invalid ring');
    }
  }
  const names = Array.isArray(record.names) ? record.names.filter((name) => typeof name === 'string') : [];
  return {
    name: record.name,
    names: names.includes(record.name) ? names : [record.name, ...names],
    bbox: isBbox(record.bbox) ? record.bbox : bboxOfPolygons(record.polygons),
    polygons: record.polygons,
  };
}

/**
 * The locality for a listing's city. An exact normalized name wins. Otherwise
 * a whole-word containment ("תל אביב" for "תל אביב - יפו") is accepted only
 * when it points at exactly one locality. Ambiguous or unknown returns null.
 */
export function findLocality(localities: readonly Locality[], city: string): Locality | null {
  const wanted = normalizePlaceName(city);
  if (!wanted) return null;
  const exact = localities.filter((locality) =>
    locality.names.some((name) => normalizePlaceName(name) === wanted),
  );
  if (exact.length === 1) return exact[0] ?? null;
  if (exact.length > 1) return null;
  const partial = localities.filter((locality) => locality.names.some((name) => placeNamesMatch(city, name)));
  return partial.length === 1 ? (partial[0] ?? null) : null;
}

export function pointInLocality(locality: Locality, lng: number, lat: number): boolean {
  if (!pointInBbox(lng, lat, locality.bbox)) return false;
  return locality.polygons.some((polygon) => pointInPolygon(lng, lat, polygon));
}

/** Inside the outer ring and outside every hole. */
export function pointInPolygon(lng: number, lat: number, polygon: Polygon): boolean {
  const [outer, ...holes] = polygon;
  if (!outer || !pointInRing(lng, lat, outer)) return false;
  return !holes.some((hole) => pointInRing(lng, lat, hole));
}

/** Even-odd ray casting. Planar in degrees, which is fine at city scale. */
export function pointInRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i] as [number, number];
    const [xj, yj] = ring[j] as [number, number];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInBbox(lng: number, lat: number, bbox: Bbox): boolean {
  const [west, south, east, north] = bbox;
  return lng >= west && lng <= east && lat >= south && lat <= north;
}

export function bboxOfPolygons(polygons: readonly Polygon[]): Bbox {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const polygon of polygons) {
    for (const [lng, lat] of polygon[0] ?? []) {
      if (lng < west) west = lng;
      if (lng > east) east = lng;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
    }
  }
  return [west, south, east, north];
}

function isPosition(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  );
}

function isBbox(value: unknown): value is Bbox {
  return Array.isArray(value) && value.length === 4 && value.every((part) => typeof part === 'number');
}
