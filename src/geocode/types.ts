export const geoSources = ['parcel', 'address', 'manual'] as const;
export type GeoSource = (typeof geoSources)[number];

export const geoPrecisions = ['parcel', 'street', 'city'] as const;
export type GeoPrecision = (typeof geoPrecisions)[number];

export type LocatedPoint = {
  lat: number;
  lng: number;
  /** parcel: the listing's own gush/helka. address: found from the address. */
  geoSource: 'parcel' | 'address';
  geoPrecision: GeoPrecision;
  /** Block and parcel found from the address. Written only when the row has none. */
  derivedParcel?: { gush: number; helka: number };
};

/**
 * Why there is no point yet. Nothing is written: the row stays without a
 * location and is tried again on the next run, from the cache, so new
 * documents with a block and parcel locate it without anyone stepping in.
 */
export type UnlocatedReason =
  | 'parcel_not_found'
  | 'parcel_outside_coverage'
  | 'no_address'
  | 'address_not_found'
  | 'address_not_precise'
  | 'address_not_in_city';

export type LocateResult =
  | ({ status: 'located' } & LocatedPoint)
  | { status: 'unlocated'; reason: UnlocatedReason }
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
  /** null: gush/helka came with the listing or its documents. address: the geocoder found them. */
  parcelSource: string | null;
  geoSource: string | null;
  lat: number | null;
  lng: number | null;
  geocodedAt: string | null;
};

/**
 * A point found from the address, on a row that now has its own block and
 * parcel (documents arrived). The parcel centroid replaces it.
 */
export function isParcelUpgrade(
  row: Pick<PropertyGeocodeRow, 'geoSource' | 'parcelSource' | 'gush' | 'helka' | 'lat'>,
): boolean {
  return (
    row.geoSource === 'address' &&
    row.parcelSource === null &&
    row.gush !== null &&
    row.helka !== null &&
    row.lat !== null
  );
}

/** Manual pins are never touched. A row with a point is done, unless it can move to its own parcel. */
export function geocodeSkipReason(
  row: Pick<PropertyGeocodeRow, 'geoSource' | 'parcelSource' | 'gush' | 'helka' | 'lat' | 'lng'>,
): 'manual' | 'already_done' | null {
  if (row.geoSource === 'manual') return 'manual';
  if (isParcelUpgrade(row)) return null;
  if (row.lat !== null || row.lng !== null) return 'already_done';
  return null;
}
