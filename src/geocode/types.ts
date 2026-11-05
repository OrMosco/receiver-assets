export const geoSources = ['parcel', 'address', 'manual'] as const;
export type GeoSource = (typeof geoSources)[number];

export const geoPrecisions = ['parcel', 'street', 'city'] as const;
export type GeoPrecision = (typeof geoPrecisions)[number];

export type LocatedPoint = {
  lat: number;
  lng: number;
  geoSource: 'parcel' | 'address';
  geoPrecision: GeoPrecision;
};

/** Why an automatic pin was not stored. The row is flagged for a manual pin. */
export type ReviewReason =
  | 'parcel_outside_coverage'
  | 'address_not_found'
  | 'address_not_in_city'
  | 'city_unknown';

export type LocateResult =
  | ({ status: 'located' } & LocatedPoint)
  | { status: 'needs_review'; reason: ReviewReason }
  | { status: 'retry'; reason: string };

export type StoredGeocode =
  | LocateResult
  | { status: 'skipped'; reason: 'manual' | 'already_done' | 'missing' | 'not_updated' }
  | { status: 'blocked'; reason: 'review_guard' };

export type LogFields = Record<string, string | number | boolean | null>;
export type Logger = (message: string, fields?: LogFields) => void;

export function logGeocode(message: string, fields: LogFields = {}): void {
  console.log(JSON.stringify({ message, entity: 'property', ...fields }));
}

export class GeocodeRequestError extends Error {
  readonly source: 'govmap' | 'nominatim';
  readonly reason: string;

  constructor(source: 'govmap' | 'nominatim', reason: string) {
    super(`${source} request failed (${reason})`);
    this.name = 'GeocodeRequestError';
    this.source = source;
    this.reason = reason;
  }
}

export type PropertyGeocodeRow = {
  id: string;
  address: string;
  city: string;
  gush: number | null;
  helka: number | null;
  geoSource: string | null;
  lat: number | null;
  lng: number | null;
  geocodedAt: string | null;
};

export function geocodeSkipReason(
  row: Pick<PropertyGeocodeRow, 'geoSource' | 'lat' | 'lng' | 'geocodedAt'>,
): 'manual' | 'already_done' | null {
  if (row.geoSource === 'manual') return 'manual';
  if (row.geocodedAt !== null) return 'already_done';
  if (row.lat !== null || row.lng !== null) return 'already_done';
  return null;
}
