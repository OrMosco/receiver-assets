import { normalizePlaceName } from './names.ts';
import type { Queryable } from './persist.ts';

/**
 * What a provider answered for one lookup, found or not. Errors and timeouts
 * are never cached. Decisions (inside Israel, inside the city, precise enough)
 * are made again on every run.
 *
 * - govmap: a block and parcel → its centroid.
 * - nominatim: an address → a point, its place_rank and locality names.
 * - govmap_point: an ITM point → the block and parcel under it, and its centroid.
 */
export type CacheProvider = 'govmap' | 'nominatim' | 'govmap_point';

export type CachedLookup =
  | { found: true; lat: number; lng: number; details: Record<string, unknown> }
  | { found: false };

export interface GeocodeCache {
  get(provider: CacheProvider, key: string): Promise<CachedLookup | undefined>;
  put(provider: CacheProvider, key: string, value: CachedLookup): Promise<void>;
}

export function parcelCacheKey(gush: number, helka: number): string {
  return `${gush}/${helka}`;
}

/** Same address in the same city is one lookup, whatever the spacing or punctuation. */
export function addressCacheKey(address: string, city: string): string {
  return `${normalizePlaceName(address)}|${normalizePlaceName(city)}`;
}

/** ITM metres, rounded: points a metre apart share a parcel lookup. */
export function pointCacheKey(x: number, y: number): string {
  return `${Math.round(x)},${Math.round(y)}`;
}

export function createMemoryCache(): GeocodeCache & { size: () => number } {
  const entries = new Map<string, CachedLookup>();
  return {
    size: () => entries.size,
    async get(provider, key) {
      return entries.get(`${provider}:${key}`);
    },
    async put(provider, key, value) {
      const id = `${provider}:${key}`;
      if (!entries.has(id)) entries.set(id, value);
    },
  };
}

export const SELECT_CACHE_SQL = `
SELECT found, lat, lng, details
FROM geocode_cache
WHERE provider = $1 AND lookup_key = $2
`;

export const INSERT_CACHE_SQL = `
INSERT INTO geocode_cache (provider, lookup_key, found, lat, lng, details)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (provider, lookup_key) DO NOTHING
`;

/** geocode_cache (migration 018). `readOnly` serves cached answers without storing new ones (dry run). */
export function createSqlCache(sql: Queryable, options: { readOnly?: boolean } = {}): GeocodeCache {
  return {
    async get(provider, key) {
      const result = await sql.query(SELECT_CACHE_SQL, [provider, key]);
      const row = result.rows[0];
      if (!row) return undefined;
      if (row.found !== true) return { found: false };
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
      const details =
        row.details && typeof row.details === 'object' ? (row.details as Record<string, unknown>) : {};
      return { found: true, lat, lng, details };
    },
    async put(provider, key, value) {
      if (options.readOnly) return;
      const params = value.found
        ? [provider, key, true, value.lat, value.lng, JSON.stringify(value.details)]
        : [provider, key, false, null, null, null];
      await sql.query(INSERT_CACHE_SQL, params);
    },
  };
}
