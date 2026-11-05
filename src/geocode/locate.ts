import {
  addressCacheKey,
  parcelCacheKey,
  pointCacheKey,
  type CachedLookup,
  type CacheProvider,
  type GeocodeCache,
} from './cache.ts';
import { fetchParcelAtPoint, fetchParcelPoint } from './govmap.ts';
import { isPlausibleIsrael, wgs84ToItm } from './itm.ts';
import { placeNamesMatch } from './names.ts';
import { fetchNominatimHit, HOUSE_RANK, NOMINATIM_MIN_INTERVAL_MS } from './nominatim.ts';
import { createRateLimiter } from './rate-limit.ts';
import {
  GeocodeRequestError,
  type LocateResult,
  type Logger,
  logGeocode,
  type UnlocatedReason,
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
  /** Provider answers already fetched. Each parcel, address, and point is requested once. */
  cache?: GeocodeCache;
  /** Optional contact address sent to Nominatim, as its usage policy suggests. */
  nominatimEmail?: string | null;
  /** Gap between Survey of Israel requests. */
  minIntervalMs?: number;
  limit?: Limiter;
  /** Nominatim allows one request per second. Defaults to a 1.1 s limiter. */
  nominatimLimit?: Limiter;
  logger?: Logger;
};

/**
 * One WGS84 point for a property, from free sources only. No token, no paid
 * service. Mapbox is used by the website for map tiles only.
 *
 * 1. The listing's block and parcel (גוש / חלקה): the Survey of Israel
 *    parcel centroid.
 * 2. Otherwise, or when that parcel is not in the cadastre, the address:
 *    OpenStreetMap Nominatim gives a house-level point inside the listing's
 *    city, then the Survey of Israel gives the parcel under that point. The
 *    point is that parcel's centroid, and the block and parcel are returned so
 *    an empty gush/helka can be filled. If no parcel is under the point, the
 *    house point itself is used.
 * 3. Nothing found: `unlocated`. No point, nothing written; the next run
 *    tries again from the cache.
 *
 * The parcel polygon is never returned.
 */
export async function locateProperty(input: LocateInput, deps: LocateDeps): Promise<LocateResult> {
  const fetchImpl = deps.fetch ?? fetch;
  const limit = deps.limit ?? createRateLimiter(deps.minIntervalMs ?? 250);
  const nominatimLimit = deps.nominatimLimit ?? createRateLimiter(NOMINATIM_MIN_INTERVAL_MS);
  const logger = deps.logger ?? logGeocode;
  const propertyId = input.id ?? null;
  const cached = cacheReader(deps.cache, logger, propertyId);
  const unlocated = (reason: UnlocatedReason, source: string): LocateResult => {
    logger('geocode.unlocated', { property_id: propertyId, source, reason });
    return { status: 'unlocated', reason };
  };
  const retry = (source: 'govmap' | 'nominatim', error: unknown): LocateResult => {
    const reason = error instanceof GeocodeRequestError ? error.reason : 'network';
    logger('geocode.retry', { property_id: propertyId, source, reason });
    return { status: 'retry', reason: `${source}_${reason}` };
  };

  let parcelMiss: UnlocatedReason | null = null;
  if (isParcelNumber(input.gush) && isParcelNumber(input.helka)) {
    const gush = input.gush;
    const helka = input.helka;
    let answer: CachedLookup;
    try {
      answer = await cached('govmap', parcelCacheKey(gush, helka), async () => {
        const point = await limit(() => fetchParcelPoint(gush, helka, fetchImpl));
        return point ? { found: true, lat: point.lat, lng: point.lng, details: {} } : { found: false };
      });
    } catch (error) {
      return retry('govmap', error);
    }
    if (answer.found && isPlausibleIsrael(answer.lat, answer.lng)) {
      logger('geocode.parcel', { property_id: propertyId, source: 'govmap', gush, helka, geo_precision: 'parcel' });
      return { status: 'located', lat: answer.lat, lng: answer.lng, geoSource: 'parcel', geoPrecision: 'parcel' };
    }
    parcelMiss = answer.found ? 'parcel_outside_coverage' : 'parcel_not_found';
    logger('geocode.parcel_miss', { property_id: propertyId, source: 'govmap', gush, helka, reason: parcelMiss });
  }

  const address = input.address.trim();
  const city = input.city.trim();
  if (!address || !city) return unlocated(parcelMiss ?? 'no_address', 'nominatim');

  let hit: CachedLookup;
  try {
    hit = await cached('nominatim', addressCacheKey(address, city), async () => {
      const found = await nominatimLimit(() =>
        fetchNominatimHit(address, city, fetchImpl, { email: deps.nominatimEmail ?? null }),
      );
      return found
        ? { found: true, lat: found.lat, lng: found.lng, details: { rank: found.rank, localities: found.localities } }
        : { found: false };
    });
  } catch (error) {
    return retry('nominatim', error);
  }
  if (!hit.found || !isPlausibleIsrael(hit.lat, hit.lng)) return unlocated('address_not_found', 'nominatim');
  const rank = Number(hit.details.rank);
  if (!Number.isFinite(rank) || rank < HOUSE_RANK) return unlocated('address_not_precise', 'nominatim');
  const localities = Array.isArray(hit.details.localities)
    ? hit.details.localities.filter((name): name is string => typeof name === 'string')
    : [];
  if (!localities.some((name) => placeNamesMatch(city, name))) {
    return unlocated('address_not_in_city', 'nominatim');
  }

  const itm = wgs84ToItm(hit.lng, hit.lat);
  let parcel: CachedLookup;
  try {
    parcel = await cached('govmap_point', pointCacheKey(itm.x, itm.y), async () => {
      const found = await limit(() => fetchParcelAtPoint(itm.x, itm.y, fetchImpl));
      return found
        ? { found: true, lat: found.lat, lng: found.lng, details: { gush: found.gush, helka: found.helka } }
        : { found: false };
    });
  } catch (error) {
    return retry('govmap', error);
  }

  const gush = parcel.found ? Number(parcel.details.gush) : NaN;
  const helka = parcel.found ? Number(parcel.details.helka) : NaN;
  if (parcel.found && isParcelNumber(gush) && isParcelNumber(helka) && isPlausibleIsrael(parcel.lat, parcel.lng)) {
    logger('geocode.address_parcel', {
      property_id: propertyId,
      source: 'nominatim+govmap',
      gush,
      helka,
      geo_precision: 'parcel',
    });
    return {
      status: 'located',
      lat: parcel.lat,
      lng: parcel.lng,
      geoSource: 'address',
      geoPrecision: 'parcel',
      derivedParcel: { gush, helka },
    };
  }

  logger('geocode.address', { property_id: propertyId, source: 'nominatim', geo_precision: 'street' });
  return { status: 'located', lat: hit.lat, lng: hit.lng, geoSource: 'address', geoPrecision: 'street' };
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
