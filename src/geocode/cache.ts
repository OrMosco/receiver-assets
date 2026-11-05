import { normalizePlaceName } from './names.ts';
import type { Queryable } from './persist.ts';
import type { GeoPrecision } from './types.ts';

/**
 * What a provider answered for one lookup. The decision (inside the city,
 * inside Israel) is made again on every run, so a new boundaries file applies
 * to cached answers too. Errors and timeouts are never cached.
 */
export type CachedLookup =
  | { found: true; lat: number; lng: number; precision: GeoPrecision }
  | { found: false };

export type CacheProvider = 'govmap' | 'nominatim';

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
SELECT found, lat, lng, geo_precision
FROM geocode_cache
WHERE provider = $1 AND lookup_key = $2
`;

export const INSERT_CACHE_SQL = `
INSERT INTO geocode_cache (provider, lookup_key, found, lat, lng, geo_precision)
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
      const precision = row.geo_precision;
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        (precision !== 'parcel' && precision !== 'street' && precision !== 'city')
      ) {
        return undefined;
      }
      return { found: true, lat, lng, precision };
    },
    async put(provider, key, value) {
      if (options.readOnly) return;
      const params = value.found
        ? [provider, key, true, value.lat, value.lng, value.precision]
        : [provider, key, false, null, null, null];
      await sql.query(INSERT_CACHE_SQL, params);
    },
  };
}
