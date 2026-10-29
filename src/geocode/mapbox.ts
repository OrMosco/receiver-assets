import { GeocodeRequestError, type GeoPrecision } from './types.ts';

export const MAPBOX_FORWARD_URL = 'https://api.mapbox.com/search/geocode/v6/forward';

const MAX_BODY_CHARS = 1_000_000;

export type MapboxPoint = {
  lat: number;
  lng: number;
  precision: GeoPrecision;
  names: string[];
  bbox: [number, number, number, number] | null;
};

export function mapboxForwardUrl(
  query: string,
  token: string,
  options: { limit: number; types?: string },
): string {
  const params = new URLSearchParams({
    q: query,
    country: 'il',
    language: 'he',
    limit: String(options.limit),
    permanent: 'true',
    access_token: token,
  });
  if (options.types) params.set('types', options.types);
  return `${MAPBOX_FORWARD_URL}?${params.toString()}`;
}

export function normalizePlaceName(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['"׳״`.\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function placeNamesMatch(city: string, candidate: string): boolean {
  const left = normalizePlaceName(city);
  const right = normalizePlaceName(candidate);
  if (!left || !right) return false;
  if (left === right) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = shorter === left ? right : left;
  if (shorter.length < 3) return false;
  return longer.includes(shorter);
}

export function pointInsideBbox(
  lng: number,
  lat: number,
  bbox: [number, number, number, number],
): boolean {
  const [west, south, east, north] = bbox;
  return lng >= west && lng <= east && lat >= south && lat <= north;
}

export function pickCityBbox(
  features: readonly MapboxPoint[],
  city: string,
): [number, number, number, number] | null {
  const matches = features.filter(
    (feature) => feature.bbox && feature.names.some((name) => placeNamesMatch(city, name)),
  );
  const exact = matches.find((feature) =>
    feature.names.some((name) => normalizePlaceName(name) === normalizePlaceName(city)),
  );
  return (exact ?? matches[0])?.bbox ?? null;
}

export async function fetchMapboxPoints(
  query: string,
  token: string,
  options: { limit: number; types?: string },
  fetchImpl: typeof fetch,
): Promise<MapboxPoint[]> {
  const url = mapboxForwardUrl(query, token, options);
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new GeocodeRequestError('mapbox', 'network');
  }
  if (response.status === 401 || response.status === 403) {
    throw new GeocodeRequestError('mapbox', 'unauthorized');
  }
  if (!response.ok) {
    throw new GeocodeRequestError('mapbox', `http_${response.status}`);
  }
  const text = await response.text();
  if (text.length > MAX_BODY_CHARS) {
    throw new GeocodeRequestError('mapbox', 'body_too_large');
  }
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    throw new GeocodeRequestError('mapbox', 'invalid_json');
  }
  return mapboxPointsFromBody(body);
}

export function mapboxPointsFromBody(body: unknown): MapboxPoint[] {
  if (!body || typeof body !== 'object') {
    throw new GeocodeRequestError('mapbox', 'invalid_json');
  }
  const features = (body as { features?: unknown }).features;
  if (!Array.isArray(features)) {
    throw new GeocodeRequestError('mapbox', 'invalid_json');
  }
  const points: MapboxPoint[] = [];
  for (const feature of features) {
    const point = pointFromFeature(feature);
    if (point) points.push(point);
  }
  return points;
}

function pointFromFeature(feature: unknown): MapboxPoint | null {
  if (!feature || typeof feature !== 'object') return null;
  const record = feature as {
    bbox?: unknown;
    geometry?: { type?: unknown; coordinates?: unknown };
    properties?: Record<string, unknown>;
  };
  const properties = record.properties ?? {};
  const precision = precisionOf(properties);
  const coords = coordinatePair(properties, record.geometry);
  if (!precision || !coords) return null;
  return {
    lat: coords.lat,
    lng: coords.lng,
    precision,
    names: featureNames(properties),
    bbox: bboxOf(record.bbox) ?? bboxOf(properties.bbox),
  };
}

function precisionOf(properties: Record<string, unknown>): GeoPrecision | null {
  const featureType = properties.feature_type;
  const coordinates = properties.coordinates;
  const accuracy =
    coordinates && typeof coordinates === 'object'
      ? (coordinates as { accuracy?: unknown }).accuracy
      : undefined;
  if (
    featureType === 'address' ||
    featureType === 'street' ||
    featureType === 'secondary_address' ||
    featureType === 'block' ||
    accuracy === 'rooftop' ||
    accuracy === 'parcel' ||
    accuracy === 'point' ||
    accuracy === 'interpolated' ||
    accuracy === 'street'
  ) {
    return 'street';
  }
  if (
    featureType === 'place' ||
    featureType === 'locality' ||
    featureType === 'neighborhood' ||
    featureType === 'district' ||
    featureType === 'region' ||
    featureType === 'postcode'
  ) {
    return 'city';
  }
  return null;
}

function coordinatePair(
  properties: Record<string, unknown>,
  geometry: { type?: unknown; coordinates?: unknown } | undefined,
): { lat: number; lng: number } | null {
  const coordinates = properties.coordinates;
  if (coordinates && typeof coordinates === 'object') {
    const pair = coordinates as { longitude?: unknown; latitude?: unknown };
    if (typeof pair.longitude === 'number' && typeof pair.latitude === 'number') {
      return { lng: pair.longitude, lat: pair.latitude };
    }
  }
  if (
    geometry?.type === 'Point' &&
    Array.isArray(geometry.coordinates) &&
    typeof geometry.coordinates[0] === 'number' &&
    typeof geometry.coordinates[1] === 'number'
  ) {
    return { lng: geometry.coordinates[0], lat: geometry.coordinates[1] };
  }
  return null;
}

function featureNames(properties: Record<string, unknown>): string[] {
  const names: string[] = [];
  for (const key of ['name', 'place_formatted', 'full_address']) {
    const value = properties[key];
    if (typeof value === 'string' && value.trim()) names.push(value);
  }
  const context = properties.context;
  if (context && typeof context === 'object') {
    for (const key of ['place', 'locality']) {
      const entry = (context as Record<string, unknown>)[key];
      if (entry && typeof entry === 'object') {
        const name = (entry as { name?: unknown }).name;
        if (typeof name === 'string' && name.trim()) names.push(name);
      }
    }
  }
  return names;
}

function bboxOf(value: unknown): [number, number, number, number] | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  if (!value.every((part) => typeof part === 'number' && Number.isFinite(part))) return null;
  return [value[0], value[1], value[2], value[3]];
}
