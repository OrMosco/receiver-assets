import type { LocateResult, PropertyGeocodeRow, StoredGeocode } from './types.ts';

export type Queryable = {
  query: (
    sql: string,
    params?: unknown[],
  ) => Promise<{ rowCount: number | null; rows: Record<string, unknown>[] }>;
};

export const SELECT_PROPERTY_SQL = `
SELECT id, address, city, gush, helka, parcel_source, geo_source, lat, lng, geocoded_at
FROM properties
WHERE id = $1
`;

/**
 * Rows that still need a point, plus address points whose row now has its own
 * block and parcel. Rows without a point are scanned every run on purpose:
 * answers come from geocode_cache, so a repeat costs no request, and a row is
 * located as soon as documents add its block and parcel.
 */
const PENDING_CONDITION = `
  geo_source IS DISTINCT FROM 'manual'
  AND (
    (lat IS NULL AND lng IS NULL)
    OR (
      geo_source = 'address'
      AND parcel_source IS NULL
      AND gush IS NOT NULL
      AND helka IS NOT NULL
    )
  )`;

export const LIST_PENDING_SQL = `
SELECT id
FROM properties
WHERE ${PENDING_CONDITION}
ORDER BY created_at, id
LIMIT $1
`;

/**
 * $6/$7: a block and parcel found from the address. They fill gush/helka only
 * when both are empty, and mark parcel_source = 'address'. A listing's own
 * gush/helka is never replaced. SET expressions read the row before the update.
 */
export const UPDATE_LOCATION_SQL = `
UPDATE properties
SET
  lat = $2,
  lng = $3,
  geo_source = $4,
  geo_precision = $5,
  geocoded_at = clock_timestamp(),
  gush = CASE WHEN $6::integer IS NOT NULL AND gush IS NULL AND helka IS NULL THEN $6::integer ELSE gush END,
  helka = CASE WHEN $6::integer IS NOT NULL AND gush IS NULL AND helka IS NULL THEN $7::integer ELSE helka END,
  parcel_source = CASE
    WHEN $6::integer IS NOT NULL AND gush IS NULL AND helka IS NULL THEN 'address'
    ELSE parcel_source
  END
WHERE id = $1
  AND ${PENDING_CONDITION}
RETURNING lat, lng, geo_source, geo_precision, geocoded_at
`;

export async function loadProperty(sql: Queryable, propertyId: string): Promise<PropertyGeocodeRow | null> {
  const result = await sql.query(SELECT_PROPERTY_SQL, [propertyId]);
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    address: typeof row.address === 'string' ? row.address : '',
    city: typeof row.city === 'string' ? row.city : '',
    gush: asInt(row.gush),
    helka: asInt(row.helka),
    parcelSource: typeof row.parcel_source === 'string' ? row.parcel_source : null,
    geoSource: typeof row.geo_source === 'string' ? row.geo_source : null,
    lat: asFloat(row.lat),
    lng: asFloat(row.lng),
    geocodedAt: asTimestamp(row.geocoded_at),
  };
}

export async function listPendingPropertyIds(sql: Queryable, limit: number | null): Promise<string[]> {
  const result = await sql.query(LIST_PENDING_SQL, [limit]);
  return result.rows.map((row) => String(row.id));
}

export async function writeLocation(
  sql: Queryable,
  propertyId: string,
  located: Extract<LocateResult, { status: 'located' }>,
): Promise<StoredGeocode> {
  const params = [
    propertyId,
    located.lat,
    located.lng,
    located.geoSource,
    located.geoPrecision,
    located.derivedParcel?.gush ?? null,
    located.derivedParcel?.helka ?? null,
  ];
  const result = await sql.query(UPDATE_LOCATION_SQL, params);
  if ((result.rowCount ?? 0) === 0) {
    return { status: 'skipped', reason: 'not_updated' };
  }
  const saved = result.rows[0];
  if (!saved || asTimestamp(saved.geocoded_at) === null || asFloat(saved.lat) === null) {
    return { status: 'blocked', reason: 'review_guard' };
  }
  return located;
}

function asInt(value: unknown): number | null {
  if (value == null || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(number) ? number : null;
}

function asFloat(value: unknown): number | null {
  if (value == null || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function asTimestamp(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' && value.trim()) return value;
  return null;
}
