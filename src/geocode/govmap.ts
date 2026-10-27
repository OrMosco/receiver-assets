import { geometryCentroid } from './centroid.ts';
import { itmToWgs84 } from './itm.ts';
import { GeocodeRequestError } from './types.ts';

/** Survey of Israel open WFS. Parcels_ITM is the cadastre in EPSG:2039. No API token. */
export const GOVMAP_PARCEL_WFS = 'https://open.govmap.gov.il/geoserver/opendata/ows';
export const GOVMAP_PARCEL_LAYER = 'opendata:Parcels_ITM';

const MAX_BODY_CHARS = 2_000_000;

export type ParcelHit = { lat: number; lng: number };

export function govmapParcelUrl(gush: number, helka: number): string {
  const params = new URLSearchParams({
    service: 'WFS',
    version: '2.0.0',
    request: 'GetFeature',
    typeNames: GOVMAP_PARCEL_LAYER,
    outputFormat: 'application/json',
    count: '5',
    CQL_FILTER: `GUSH_NUM=${gush} AND PARCEL=${helka}`,
  });
  return `${GOVMAP_PARCEL_WFS}?${params.toString()}`;
}

export function isEpsg2039(crs: unknown): boolean {
  const name = crsName(crs);
  if (!name) return false;
  return /EPSG(?::|::|\/)(?:0\/)?2039\b/i.test(name);
}

/**
 * Reads one parcel feature and returns its centroid in WGS84.
 * The polygon is discarded. `not_found` is an empty, well-formed answer.
 * A missing or non-2039 CRS is a retry: the coordinates are not guessed.
 */
export function parcelPointFromGeoJson(
  body: unknown,
  gush: number,
  helka: number,
): ParcelHit | null {
  if (!body || typeof body !== 'object') {
    throw new GeocodeRequestError('govmap', 'invalid_json');
  }
  const collection = body as { crs?: unknown; features?: unknown };
  if (!isEpsg2039(collection.crs)) {
    throw new GeocodeRequestError('govmap', 'unexpected_crs');
  }
  if (!Array.isArray(collection.features)) {
    throw new GeocodeRequestError('govmap', 'invalid_json');
  }

  let best: { area: number; lat: number; lng: number } | null = null;
  for (const feature of collection.features) {
    const hit = featurePoint(feature, gush, helka);
    if (!hit) continue;
    if (!best || hit.area > best.area) best = hit;
  }
  if (!best) return null;
  return { lat: best.lat, lng: best.lng };
}

export async function fetchParcelPoint(
  gush: number,
  helka: number,
  fetchImpl: typeof fetch,
): Promise<ParcelHit | null> {
  const url = govmapParcelUrl(gush, helka);
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: {
        accept: 'application/json',
        'user-agent': 'receiver-assets/geocode',
      },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new GeocodeRequestError('govmap', 'network');
  }
  if (!response.ok) {
    throw new GeocodeRequestError('govmap', `http_${response.status}`);
  }
  const text = await response.text();
  if (text.length > MAX_BODY_CHARS) {
    throw new GeocodeRequestError('govmap', 'body_too_large');
  }
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    throw new GeocodeRequestError('govmap', 'invalid_json');
  }
  return parcelPointFromGeoJson(body, gush, helka);
}

function crsName(crs: unknown): string | null {
  if (!crs || typeof crs !== 'object') return null;
  const properties = (crs as { properties?: unknown }).properties;
  if (!properties || typeof properties !== 'object') return null;
  const name = (properties as { name?: unknown }).name;
  return typeof name === 'string' ? name : null;
}

function featurePoint(
  feature: unknown,
  gush: number,
  helka: number,
): { area: number; lat: number; lng: number } | null {
  if (!feature || typeof feature !== 'object') return null;
  const record = feature as { geometry?: unknown; properties?: unknown };
  const properties = record.properties;
  if (!properties || typeof properties !== 'object') return null;
  const props = properties as { GUSH_NUM?: unknown; PARCEL?: unknown; SHAPE_AREA?: unknown };
  if (Number(props.GUSH_NUM) !== gush || Number(props.PARCEL) !== helka) return null;
  const center = geometryCentroid(record.geometry);
  if (!center) return null;
  const wgs = itmToWgs84(center.x, center.y);
  const shapeArea = Number(props.SHAPE_AREA);
  const area = Number.isFinite(shapeArea) ? Math.abs(shapeArea) : 0;
  return { area, lat: wgs.lat, lng: wgs.lng };
}
