import {
  addressCacheKey,
  parcelCacheKey,
  type CachedLookup,
  type CacheProvider,
  type GeocodeCache,
} from './cache.ts';
import { fetchParcelPoint } from './govmap.ts';
import { isPlausibleIsrael } from './itm.ts';
import { findLocality, pointInLocality, type Locality } from './localities.ts';
import { fetchNominatimHit, NOMINATIM_MIN_INTERVAL_MS } from './nominatim.ts';
import { createRateLimiter } from './rate-limit.ts';
import {
  GeocodeRequestError,
  type LocateResult,
  type Logger,
  logGeocode,
} from './types.ts';

export type LocateInput = {
  id?: string;
  address: string;
  city: string;
  gush: number | null;
  helka: number | null;
};

type Limiter = <T>(run: () => Promise<T>) => Promise<T>;

export type LocateDeps = {
  fetch?: typeof fetch;
  /** Locality boundaries from the local file. Null when the file is missing: address lookups wait. */
  localities: readonly Locality[] | null;
  /** Provider answers already fetched. Each parcel and each address is requested once. */
  cache?: GeocodeCache;
  /** Optional contact address sent to Nominatim, as its usage policy suggests for bulk use. */
  nominatimEmail?: string | null;
  /** Gap between Survey of Israel requests. */
  minIntervalMs?: number;
  limit?: Limiter;
  /** Nominatim allows one request per second. Defaults to a 1.1 s limiter. */
  nominatimLimit?: Limiter;
  logger?: Logger;
};

/**
 * One WGS84 point for a property, from free sources only.
 *
 * 1. Block and parcel (גוש / חלקה): the Survey of Israel parcel centroid.
 * 2. Otherwise the address, through OpenStreetMap Nominatim, kept only when
 *    the point is inside the city's polygon in the local boundaries file.
 *
 * Every provider answer is cached, so a parcel or an address is requested
 * once. The parcel polygon is never returned. Mapbox is used by the website
 * for map tiles only, never here.
 */
export async function locateProperty(input: LocateInput, deps: LocateDeps): Promise<LocateResult> {
  const fetchImpl = deps.fetch ?? fetch;
  const limit = deps.limit ?? createRateLimiter(deps.minIntervalMs ?? 250);
  const nominatimLimit = deps.nominatimLimit ?? createRateLimiter(NOMINATIM_MIN_INTERVAL_MS);
  const logger = deps.logger ?? logGeocode;
  const propertyId = input.id ?? null;
  const cached = cacheReader(deps.cache, logger, propertyId);

  if (isParcelNumber(input.gush) && isParcelNumber(input.helka)) {
    const gush = input.gush;
    const helka = input.helka;
    try {
      const answer = await cached('govmap', parcelCacheKey(gush, helka), async () => {
        const point = await limit(() => fetchParcelPoint(gush, helka, fetchImpl));
        return point
          ? { found: true, lat: point.lat, lng: point.lng, precision: 'parcel' }
          : { found: false };
      });
      if (answer.found) {
        if (!isPlausibleIsrael(answer.lat, answer.lng)) {
          logger('geocode.needs_review', {
            property_id: propertyId,
            source: 'govmap',
            reason: 'parcel_outside_coverage',
            gush,
            helka,
          });
          return { status: 'needs_review', reason: 'parcel_outside_coverage' };
        }
        logger('geocode.parcel', {
          property_id: propertyId,
          source: 'govmap',
          gush,
          helka,
          geo_precision: 'parcel',
        });
        return {
          status: 'located',
          lat: answer.lat,
          lng: answer.lng,
          geoSource: 'parcel',
          geoPrecision: 'parcel',
        };
      }
      logger('geocode.parcel_miss', { property_id: propertyId, source: 'govmap', gush, helka });
    } catch (error) {
      const reason = error instanceof GeocodeRequestError ? error.reason : 'network';
      logger('geocode.retry', { property_id: propertyId, source: 'govmap', reason, gush, helka });
      return { status: 'retry', reason: `govmap_${reason}` };
    }
  }

  const address = input.address.trim();
  const city = input.city.trim();
  if (!address || !city) {
    logger('geocode.needs_review', { property_id: propertyId, source: 'nominatim', reason: 'city_unknown' });
    return { status: 'needs_review', reason: 'city_unknown' };
  }

  if (!deps.localities) {
    logger('geocode.retry', {
      property_id: propertyId,
      source: 'localities',
      reason: 'missing_locality_boundaries',
    });
    return { status: 'retry', reason: 'missing_locality_boundaries' };
  }

  // Checked before the request: a city we cannot verify is not worth a lookup.
  const locality = findLocality(deps.localities, city);
  if (!locality) {
    logger('geocode.needs_review', { property_id: propertyId, source: 'localities', reason: 'city_unknown' });
    return { status: 'needs_review', reason: 'city_unknown' };
  }

  let answer: CachedLookup;
  try {
    answer = await cached('nominatim', addressCacheKey(address, city), async () => {
      const hit = await nominatimLimit(() =>
        fetchNominatimHit(address, city, fetchImpl, { email: deps.nominatimEmail ?? null }),
      );
      return hit ? { found: true, lat: hit.lat, lng: hit.lng, precision: hit.precision } : { found: false };
    });
  } catch (error) {
    const reason = error instanceof GeocodeRequestError ? error.reason : 'network';
    logger('geocode.retry', { property_id: propertyId, source: 'nominatim', reason });
    return { status: 'retry', reason: `nominatim_${reason}` };
  }

  if (!answer.found) {
    logger('geocode.needs_review', { property_id: propertyId, source: 'nominatim', reason: 'address_not_found' });
    return { status: 'needs_review', reason: 'address_not_found' };
  }
  if (!pointInLocality(locality, answer.lng, answer.lat)) {
    logger('geocode.needs_review', {
      property_id: propertyId,
      source: 'nominatim',
      reason: 'address_not_in_city',
      locality: locality.name,
    });
    return { status: 'needs_review', reason: 'address_not_in_city' };
  }

  logger('geocode.address', {
    property_id: propertyId,
    source: 'nominatim',
    geo_precision: answer.precision,
    locality: locality.name,
  });
  return {
    status: 'located',
    lat: answer.lat,
    lng: answer.lng,
    geoSource: 'address',
    geoPrecision: answer.precision,
  };
}

/**
 * Reads the cache, and on a miss runs `fetchAnswer` and stores its answer.
 * A cache that fails to read or write is logged and treated as a miss, so a
 * database hiccup costs one extra request, not the whole run.
 */
function cacheReader(cache: GeocodeCache | undefined, logger: Logger, propertyId: string | null) {
  return async function cached(
    provider: CacheProvider,
    key: string,
    fetchAnswer: () => Promise<CachedLookup>,
  ): Promise<CachedLookup> {
    if (cache) {
      try {
        const hit = await cache.get(provider, key);
        if (hit) {
          logger('geocode.cache_hit', { property_id: propertyId, source: provider, found: hit.found });
          return hit;
        }
      } catch {
        logger('geocode.cache_error', { property_id: propertyId, source: provider, op: 'get' });
      }
    }
    const answer = await fetchAnswer();
    if (cache) {
      try {
        await cache.put(provider, key, answer);
      } catch {
        logger('geocode.cache_error', { property_id: propertyId, source: provider, op: 'put' });
      }
    }
    return answer;
  };
}

function isParcelNumber(value: number | null): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}
