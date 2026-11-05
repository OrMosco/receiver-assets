import { GeocodeRequestError, type GeoPrecision } from './types.ts';

/**
 * OpenStreetMap Nominatim, the free public instance. No token.
 * Usage policy (https://operations.osmfoundation.org/policies/nominatim/):
 * at most one request per second, an identifying User-Agent, and results
 * cached. The caller enforces the interval and the cache.
 */
export const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
export const NOMINATIM_MIN_INTERVAL_MS = 1100;
export const NOMINATIM_USER_AGENT = 'receiver-assets-geocoder/1.0 (property listings, Israel)';

const MAX_BODY_CHARS = 500_000;

export type NominatimHit = { lat: number; lng: number; precision: GeoPrecision };

export function nominatimSearchUrl(address: string, city: string, email: string | null = null): string {
  const params = new URLSearchParams({
    q: `${address}, ${city}`,
    format: 'jsonv2',
    countrycodes: 'il',
    'accept-language': 'he',
    addressdetails: '0',
    limit: '1',
  });
  if (email) params.set('email', email);
  return `${NOMINATIM_SEARCH_URL}?${params.toString()}`;
}

/** Null when Nominatim answered and found nothing usable. Throws on transport or HTTP errors. */
export async function fetchNominatimHit(
  address: string,
  city: string,
  fetchImpl: typeof fetch,
  options: { email?: string | null; userAgent?: string } = {},
): Promise<NominatimHit | null> {
  const url = nominatimSearchUrl(address, city, options.email ?? null);
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: {
        accept: 'application/json',
        'user-agent': options.userAgent ?? NOMINATIM_USER_AGENT,
      },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new GeocodeRequestError('nominatim', 'network');
  }
  if (response.status === 429) throw new GeocodeRequestError('nominatim', 'rate_limited');
  if (response.status === 403) throw new GeocodeRequestError('nominatim', 'forbidden');
  if (!response.ok) throw new GeocodeRequestError('nominatim', `http_${response.status}`);
  const text = await response.text();
  if (text.length > MAX_BODY_CHARS) throw new GeocodeRequestError('nominatim', 'body_too_large');
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    throw new GeocodeRequestError('nominatim', 'invalid_json');
  }
  return nominatimHitFromBody(body);
}

export function nominatimHitFromBody(body: unknown): NominatimHit | null {
  if (!Array.isArray(body)) throw new GeocodeRequestError('nominatim', 'invalid_json');
  for (const place of body) {
    const hit = hitFromPlace(place);
    if (hit) return hit;
  }
  return null;
}

/**
 * place_rank: 30 a building or house number, 26-27 a street, 16-25 a city,
 * town, village, suburb, or neighbourhood. Coarser hits (region, country) are dropped.
 */
export function precisionFromRank(rank: number): GeoPrecision | null {
  if (!Number.isFinite(rank)) return null;
  if (rank >= 26) return 'street';
  if (rank >= 16) return 'city';
  return null;
}

function hitFromPlace(place: unknown): NominatimHit | null {
  if (!place || typeof place !== 'object') return null;
  const record = place as { lat?: unknown; lon?: unknown; place_rank?: unknown };
  const lat = Number(record.lat);
  const lng = Number(record.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const precision = precisionFromRank(Number(record.place_rank));
  if (!precision) return null;
  return { lat, lng, precision };
}
