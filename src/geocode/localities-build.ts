import { isEpsg2039 } from './govmap.ts';
import { isPlausibleIsrael, itmToWgs84 } from './itm.ts';
import { bboxOfPolygons, type Locality, type LocalityFile, type Polygon, type Ring } from './localities.ts';
import { normalizePlaceName } from './names.ts';

/** Property names tried, in order, for the Hebrew locality name. */
export const DEFAULT_NAME_FIELDS = ['MUN_HEB', 'Muni_Heb', 'SHEM_YISHUV', 'LocNameHeb', 'name:he', 'name', 'NAME'];
/** Extra names that are also matched (English, alternative spellings). */
export const DEFAULT_ALIAS_FIELDS = ['MUN_ENG', 'Muni_Eng', 'SHEM_YISHUV_ENGLISH', 'name:en', 'alt_name', 'official_name'];

export type BuildOptions = {
  source: string;
  nameFields?: readonly string[];
  aliasFields?: readonly string[];
  /** Decimal places kept. 5 is about one metre. */
  precision?: number;
  now?: Date;
};

export type BuildReport = { file: LocalityFile; skipped: { index: number; reason: string }[] };

/**
 * Turns a GeoJSON FeatureCollection of locality or municipal boundaries into
 * the compact file `locateProperty` reads. Accepts WGS84 or EPSG:2039 (ITM,
 * converted here). Features with the same name are merged, which handles
 * municipalities published as several parts.
 */
export function buildLocalityFile(geojson: unknown, options: BuildOptions): BuildReport {
  if (!geojson || typeof geojson !== 'object') throw new Error('input is not a GeoJSON object');
  const collection = geojson as { crs?: unknown; features?: unknown };
  if (!Array.isArray(collection.features)) throw new Error('input has no features array');
  const nameFields = options.nameFields ?? DEFAULT_NAME_FIELDS;
  const aliasFields = options.aliasFields ?? DEFAULT_ALIAS_FIELDS;
  const digits = options.precision ?? 5;
  const declaredItm = isEpsg2039(collection.crs);

  const byName = new Map<string, Locality>();
  const skipped: BuildReport['skipped'] = [];

  collection.features.forEach((feature, index) => {
    if (!feature || typeof feature !== 'object') {
      skipped.push({ index, reason: 'not a feature' });
      return;
    }
    const record = feature as { properties?: Record<string, unknown> | null; geometry?: unknown };
    const properties = record.properties ?? {};
    const name = firstString(properties, nameFields);
    if (!name) {
      skipped.push({ index, reason: 'no name' });
      return;
    }
    const rawPolygons = polygonsOf(record.geometry);
    if (rawPolygons.length === 0) {
      skipped.push({ index, reason: `no polygon (${name})` });
      return;
    }
    const itm = declaredItm || looksLikeItm(rawPolygons);
    const polygons = rawPolygons
      .map((polygon) => cleanPolygon(polygon, itm, digits))
      .filter((polygon): polygon is Polygon => polygon !== null);
    if (polygons.length === 0) {
      skipped.push({ index, reason: `degenerate polygon (${name})` });
      return;
    }
    const [lng, lat] = polygons[0]?.[0]?.[0] ?? [NaN, NaN];
    if (!isPlausibleIsrael(lat, lng)) {
      skipped.push({ index, reason: `outside Israel, wrong CRS? (${name})` });
      return;
    }

    const aliases = aliasFields
      .map((field) => properties[field])
      .filter((value): value is string => typeof value === 'string' && value.trim() !== '')
      .map((value) => value.trim());
    const key = normalizePlaceName(name);
    const existing = byName.get(key);
    if (existing) {
      existing.polygons.push(...polygons);
      for (const alias of aliases) if (!existing.names.includes(alias)) existing.names.push(alias);
      existing.bbox = bboxOfPolygons(existing.polygons);
      return;
    }
    const names = [name, ...aliases.filter((alias) => alias !== name)];
    byName.set(key, { name, names: [...new Set(names)], bbox: bboxOfPolygons(polygons), polygons });
  });

  const localities = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  return {
    file: { source: options.source, generated_at: (options.now ?? new Date()).toISOString(), localities },
    skipped,
  };
}

function firstString(properties: Record<string, unknown>, fields: readonly string[]): string | null {
  for (const field of fields) {
    const value = properties[field];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function polygonsOf(geometry: unknown): number[][][][] {
  if (!geometry || typeof geometry !== 'object') return [];
  const record = geometry as { type?: unknown; coordinates?: unknown; geometries?: unknown };
  if (record.type === 'Polygon' && Array.isArray(record.coordinates)) return [record.coordinates as number[][][]];
  if (record.type === 'MultiPolygon' && Array.isArray(record.coordinates)) {
    return record.coordinates as number[][][][];
  }
  if (record.type === 'GeometryCollection' && Array.isArray(record.geometries)) {
    return record.geometries.flatMap((part) => polygonsOf(part));
  }
  return [];
}

/** No CRS member and metre-sized numbers: treat as ITM rather than drop the feature. */
function looksLikeItm(polygons: number[][][][]): boolean {
  const first = polygons[0]?.[0]?.[0];
  return Array.isArray(first) && Math.abs(Number(first[0])) > 1000 && Math.abs(Number(first[1])) > 1000;
}

function cleanPolygon(polygon: number[][][], itm: boolean, digits: number): Polygon | null {
  const rings: Ring[] = [];
  for (const [index, raw] of polygon.entries()) {
    const ring = cleanRing(raw, itm, digits);
    if (!ring) {
      if (index === 0) return null;
      continue;
    }
    rings.push(ring);
  }
  return rings.length > 0 ? rings : null;
}

function cleanRing(raw: unknown, itm: boolean, digits: number): Ring | null {
  if (!Array.isArray(raw)) return null;
  const factor = 10 ** digits;
  const ring: Ring = [];
  for (const position of raw) {
    if (!Array.isArray(position)) continue;
    const x = Number(position[0]);
    const y = Number(position[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const point = itm ? itmToWgs84(x, y) : { lng: x, lat: y };
    const next: [number, number] = [
      Math.round(point.lng * factor) / factor,
      Math.round(point.lat * factor) / factor,
    ];
    const last = ring[ring.length - 1];
    if (last && last[0] === next[0] && last[1] === next[1]) continue;
    ring.push(next);
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) ring.push([first[0], first[1]]);
  return ring.length >= 4 ? ring : null;
}
