import { fetchParcelPoint } from './govmap.ts';
import { isPlausibleIsrael } from './itm.ts';
import { fetchMapboxPoints, pickCityBbox, pointInsideBbox } from './mapbox.ts';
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

export type LocateDeps = {
  fetch?: typeof fetch;
  mapboxToken: string | null;
  minIntervalMs?: number;
  limit?: <T>(run: () => Promise<T>) => Promise<T>;
  logger?: Logger;
};

/**
 * One WGS84 point for a property.
 * A block and parcel (גוש / חלקה) use the Survey of Israel parcel centroid.
 * Otherwise the address is geocoded and kept only when the point is inside the city.
 * The parcel polygon is never returned.
 */
export async function locateProperty(input: LocateInput, deps: LocateDeps): Promise<LocateResult> {
  const fetchImpl = deps.fetch ?? fetch;
  const limit = deps.limit ?? createRateLimiter(deps.minIntervalMs ?? 250);
  const logger = deps.logger ?? logGeocode;
  const propertyId = input.id ?? null;

  if (isParcelNumber(input.gush) && isParcelNumber(input.helka)) {
    try {
      const point = await limit(() => fetchParcelPoint(input.gush as number, input.helka as number, fetchImpl));
      if (point) {
        if (!isPlausibleIsrael(point.lat, point.lng)) {
          logger('geocode.needs_review', {
            property_id: propertyId,
            source: 'govmap',
            reason: 'parcel_outside_coverage',
            gush: input.gush,
            helka: input.helka,
          });
          return { status: 'needs_review', reason: 'parcel_outside_coverage' };
        }
        logger('geocode.parcel', {
          property_id: propertyId,
          source: 'govmap',
          gush: input.gush,
          helka: input.helka,
          geo_precision: 'parcel',
        });
        return {
          status: 'located',
          lat: point.lat,
          lng: point.lng,
          geoSource: 'parcel',
          geoPrecision: 'parcel',
        };
      }
      logger('geocode.parcel_miss', {
        property_id: propertyId,
        source: 'govmap',
        gush: input.gush,
        helka: input.helka,
      });
    } catch (error) {
      const reason = error instanceof GeocodeRequestError ? error.reason : 'network';
      logger('geocode.retry', {
        property_id: propertyId,
        source: 'govmap',
        reason,
        gush: input.gush,
        helka: input.helka,
      });
      return { status: 'retry', reason: `govmap_${reason}` };
    }
  }

  const address = input.address.trim();
  const city = input.city.trim();
  if (!address || !city) {
    logger('geocode.needs_review', {
      property_id: propertyId,
      source: 'mapbox',
      reason: 'city_unknown',
    });
    return { status: 'needs_review', reason: 'city_unknown' };
  }
  if (!deps.mapboxToken) {
    logger('geocode.retry', {
      property_id: propertyId,
      source: 'mapbox',
      reason: 'missing_mapbox_token',
    });
    return { status: 'retry', reason: 'missing_mapbox_token' };
  }

  try {
    const addressHits = await limit(() =>
      fetchMapboxPoints(`${address}, ${city}, ישראל`, deps.mapboxToken as string, { limit: 1 }, fetchImpl),
    );
    const addressHit = addressHits[0];
    if (!addressHit) {
      logger('geocode.needs_review', {
        property_id: propertyId,
        source: 'mapbox',
        reason: 'address_not_found',
      });
      return { status: 'needs_review', reason: 'address_not_found' };
    }

    const cityHits = await limit(() =>
      fetchMapboxPoints(city, deps.mapboxToken as string, { limit: 5, types: 'place,locality' }, fetchImpl),
    );
    const bbox = pickCityBbox(cityHits, city);
    if (!bbox) {
      logger('geocode.needs_review', {
        property_id: propertyId,
        source: 'mapbox',
        reason: 'city_unknown',
      });
      return { status: 'needs_review', reason: 'city_unknown' };
    }
    if (!pointInsideBbox(addressHit.lng, addressHit.lat, bbox)) {
      logger('geocode.needs_review', {
        property_id: propertyId,
        source: 'mapbox',
        reason: 'address_not_in_city',
      });
      return { status: 'needs_review', reason: 'address_not_in_city' };
    }

    logger('geocode.address', {
      property_id: propertyId,
      source: 'mapbox',
      geo_precision: addressHit.precision,
    });
    return {
      status: 'located',
      lat: addressHit.lat,
      lng: addressHit.lng,
      geoSource: 'address',
      geoPrecision: addressHit.precision,
    };
  } catch (error) {
    const reason = error instanceof GeocodeRequestError ? error.reason : 'network';
    logger('geocode.retry', {
      property_id: propertyId,
      source: 'mapbox',
      reason,
    });
    return { status: 'retry', reason: `mapbox_${reason}` };
  }
}

function isParcelNumber(value: number | null): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}
