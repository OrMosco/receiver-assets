import { GeocodeRequestError } from './types.ts';

/**
 * OpenStreetMap Nominatim, the free public instance. No token.
 * Usage policy (https://operations.osmfoundation.org/policies/nominatim/):
 * at most one request per second, an identifying User-Agent, and results
 * cached. The caller enforces the interval and the cache.
 */
export const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
export const NOMINATIM_MIN_INTERVAL_MS = 1100;
export const NOMINATIM_USER_AGENT = 'receiver-assets-geocoder/1.0 (property listings, Israel)';

/** place_rank 28 and up is a building or a house number; 26-27 is only a street. */
export const HOUSE_RANK = 28;

const MAX_BODY_CHARS = 500_000;
const LOCALITY_FIELDS = ['city', 'town', 'village', 'municipality', 'hamlet', 'suburb', 'city_district'];

export type NominatimHit = {
  lat: number;
  lng: number;
  /** Nominatim place_rank. */
  rank: number;
  /** Locality names from the answer's address, used to check the listing's city. */
  localities: string[];
};

export function nominatimSearchUrl(address: string, city: string, email: string | null = null): string {
  const params = new URLSearchParams({
    q: `${address}, ${city}`,
    format: 'jsonv2',
    countrycodes: 'il',
    'accept-language': 'he',
    addressdetails: '1',
    limit: '1',
  });
  if (email) params.set('email', email);
  return `${NOMINATIM_SEARCH_URL}?${params.toString()}`;
}

/** Null when Nominatim answered and found nothing. Throws on transport or HTTP errors. */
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

function hitFromPlace(place: unknown): NominatimHit | null {
  if (!place || typeof place !== 'object') return null;
  const record = place as { lat?: unknown; lon?: unknown; place_rank?: unknown; address?: unknown };
  const lat = Number(record.lat);
  const lng = Number(record.lon);
  const rank = Number(record.place_rank);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(rank)) return null;
  const address = record.address && typeof record.address === 'object' ? (record.address as Record<string, unknown>) : {};
  const localities = LOCALITY_FIELDS.map((field) => address[field])
    .filter((value): value is string => typeof value === 'string' && value.trim() !== '')
    .map((value) => value.trim());
  return { lat, lng, rank, localities };
}
