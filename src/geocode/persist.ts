import type { LocateResult, PropertyGeocodeRow, StoredGeocode } from './types.ts';

export type Queryable = {
  query: (
    sql: string,
    params?: unknown[],
  ) => Promise<{ rowCount: number | null; rows: Record<string, unknown>[] }>;
};

export const SELECT_PROPERTY_SQL = `
SELECT id, address, city, gush, helka, geo_source, lat, lng, geocoded_at
FROM properties
WHERE id = $1
`;

export const LIST_PENDING_SQL = `
SELECT id
FROM properties
WHERE geo_source IS DISTINCT FROM 'manual'
  AND geocoded_at IS NULL
  AND lat IS NULL
  AND lng IS NULL
ORDER BY created_at, id
LIMIT $1
`;

export const UPDATE_LOCATION_SQL = `
UPDATE properties
SET
  lat = $2,
  lng = $3,
  geo_source = $4,
  geo_precision = $5,
  geocoded_at = clock_timestamp()
WHERE id = $1
  AND geo_source IS DISTINCT FROM 'manual'
  AND geocoded_at IS NULL
  AND lat IS NULL
  AND lng IS NULL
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
  located: Extract<LocateResult, { status: 'located' | 'needs_review' }>,
): Promise<StoredGeocode> {
  const params =
    located.status === 'located'
      ? [propertyId, located.lat, located.lng, located.geoSource, located.geoPrecision]
      : [propertyId, null, null, null, null];
  const result = await sql.query(UPDATE_LOCATION_SQL, params);
  if ((result.rowCount ?? 0) === 0) {
    return { status: 'skipped', reason: 'not_updated' };
  }
  const saved = result.rows[0];
  if (!saved || asTimestamp(saved.geocoded_at) === null) {
    return { status: 'blocked', reason: 'review_guard' };
  }
  if (located.status === 'needs_review') return located;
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
