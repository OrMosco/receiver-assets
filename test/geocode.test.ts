import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { geometryCentroid } from '../src/geocode/centroid.ts';
import { parseGeocodeArgs } from '../src/geocode/cli.ts';
import { govmapParcelUrl, isEpsg2039, parcelPointFromGeoJson } from '../src/geocode/govmap.ts';
import { addressCacheKey, createMemoryCache, createSqlCache, INSERT_CACHE_SQL } from '../src/geocode/cache.ts';
import { geocodeIngestedProperty } from '../src/geocode/ingest.ts';
import { isPlausibleIsrael, itmToWgs84 } from '../src/geocode/itm.ts';
import { locateProperty } from '../src/geocode/locate.ts';
import type { Locality } from '../src/geocode/localities.ts';
import { placeNamesMatch } from '../src/geocode/names.ts';
import { nominatimHitFromBody, nominatimSearchUrl, precisionFromRank } from '../src/geocode/nominatim.ts';
import { LIST_PENDING_SQL, UPDATE_LOCATION_SQL, type Queryable } from '../src/geocode/persist.ts';
import { createRateLimiter } from '../src/geocode/rate-limit.ts';
import { geocodeSkipReason, type LogFields, type Logger } from '../src/geocode/types.ts';

const PROPERTY_ID = '50000000-0000-4000-8000-0000000000aa';

/** A real Parcels_ITM ring (gush 7103, helka 43). The polygon is a fixture, not stored. */
const PARCEL_RING = [
  [179509.3125, 663884.3125],
  [179515.5579, 663886.7497],
  [179514.6315, 663884.4773],
  [179512.6875, 663880.1875],
  [179511.4219, 663878.1875],
  [179516.0896, 663875.3492],
  [179511.1722, 663864.7859],
  [179506.4338, 663856.7632],
  [179501.2477, 663846.6112],
  [179499.8829, 663843.9396],
  [179491.2656, 663849.3125],
  [179509.3125, 663884.3125],
];

const ITM_CRS = { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::2039' } };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function parcelCollection(ring: number[][] = PARCEL_RING, crs: unknown = ITM_CRS) {
  return {
    type: 'FeatureCollection',
    crs,
    features: [
      {
        type: 'Feature',
        geometry: { type: 'MultiPolygon', coordinates: [[ring]] },
        properties: { GUSH_NUM: 7103, PARCEL: 43, SHAPE_AREA: 394.518 },
      },
    ],
  };
}

/** A Nominatim jsonv2 search answer with one place. */
function nominatimPlace(lng: number, lat: number, placeRank = 30) {
  return [{ lat: String(lat), lon: String(lng), place_rank: placeRank, display_name: 'הרצל 1, תל אביב-יפו' }];
}

/** A square around central Tel Aviv with a hole, standing in for the boundaries file. */
const TEL_AVIV: Locality = {
  name: 'תל אביב - יפו',
  names: ['תל אביב - יפו', 'Tel Aviv-Yafo'],
  bbox: [34.74, 32.03, 34.85, 32.15],
  polygons: [
    [
      [
        [34.74, 32.03],
        [34.85, 32.03],
        [34.85, 32.15],
        [34.74, 32.15],
        [34.74, 32.03],
      ],
      [
        [34.8, 32.1],
        [34.81, 32.1],
        [34.81, 32.11],
        [34.8, 32.11],
        [34.8, 32.1],
      ],
    ],
  ],
};
const LOCALITIES: Locality[] = [TEL_AVIV];

function isNominatim(url: URL): boolean {
  return url.origin === 'https://nominatim.openstreetmap.org';
}

const noWait = <T>(run: () => Promise<T>) => run();

function fetchRouter(handlers: { match: (url: URL) => boolean; respond: (url: URL) => Response }[]): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const handler = handlers.find((candidate) => candidate.match(url));
    if (!handler) throw new Error(`unexpected URL ${url.origin}${url.pathname}`);
    return handler.respond(url);
  }) as typeof fetch;
}

function captureLogger(): { logger: Logger; lines: { message: string; fields: LogFields }[] } {
  const lines: { message: string; fields: LogFields }[] = [];
  return {
    lines,
    logger: (message, fields = {}) => lines.push({ message, fields }),
  };
}

type ScriptedRow = Record<string, unknown>;

function scriptedSql(options: {
  row: ScriptedRow | null;
  written?: ScriptedRow | null;
  rowCount?: number;
}): { sql: Queryable; queries: { text: string; params: unknown[] }[] } {
  const queries: { text: string; params: unknown[] }[] = [];
  const sql: Queryable = {
    async query(text, params = []) {
      queries.push({ text, params });
      if (text.includes('UPDATE properties')) {
        if (options.written === null) return { rowCount: options.rowCount ?? 1, rows: [{ geocoded_at: null }] };
        return {
          rowCount: options.rowCount ?? 1,
          rows: [
            options.written ?? {
              lat: params[1],
              lng: params[2],
              geo_source: params[3],
              geo_precision: params[4],
              geocoded_at: '2026-10-27T12:00:00.000Z',
            },
          ],
        };
      }
      if (!options.row) return { rowCount: 0, rows: [] };
      return { rowCount: 1, rows: [options.row] };
    },
  };
  return { sql, queries };
}

function freshRow(overrides: ScriptedRow = {}): ScriptedRow {
  return {
    id: PROPERTY_ID,
    address: 'הרצל 1',
    city: 'תל אביב-יפו',
    gush: null,
    helka: null,
    geo_source: null,
    lat: null,
    lng: null,
    geocoded_at: null,
    ...overrides,
  };
}

describe('ITM and parcel centroid', () => {
  it('converts a Survey of Israel ITM coordinate to WGS84', () => {
    const point = itmToWgs84(179509.3125, 663884.3125);
    assert.ok(Math.abs(point.lng - 34.781387013899185) < 1e-9);
    assert.ok(Math.abs(point.lat - 32.06752369128997) < 1e-9);
    assert.equal(isPlausibleIsrael(point.lat, point.lng), true);
  });

  it('recognizes the EPSG:2039 urn and refuses a different CRS', () => {
    assert.equal(isEpsg2039(ITM_CRS), true);
    assert.equal(isEpsg2039({ properties: { name: 'EPSG:2039' } }), true);
    assert.equal(isEpsg2039({ properties: { name: 'urn:ogc:def:crs:EPSG::4326' } }), false);
    assert.equal(isEpsg2039(undefined), false);
  });

  it('uses the shoelace centroid, including a hole, and drops the ring', () => {
    const square = geometryCentroid({
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [2, 0],
          [2, 2],
          [0, 2],
          [0, 0],
        ],
      ],
    });
    assert.ok(square);
    assert.ok(Math.abs(square.x - 1) < 1e-9);
    assert.ok(Math.abs(square.y - 1) < 1e-9);

    const withHole = geometryCentroid({
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
          [0, 0],
        ],
        [
          [1, 1],
          [1, 2],
          [2, 2],
          [2, 1],
          [1, 1],
        ],
      ],
    });
    assert.ok(withHole);
    assert.ok(Math.abs(withHole.x - 30.5 / 15) < 1e-9);
    assert.ok(Math.abs(withHole.y - 30.5 / 15) < 1e-9);
    assert.equal('coordinates' in withHole, false);
  });

  it('turns the public parcel feature into one WGS84 point', () => {
    const point = parcelPointFromGeoJson(parcelCollection(), 7103, 43);
    assert.ok(point);
    assert.ok(Math.abs(point.lng - 34.78133579901448) < 1e-8);
    assert.ok(Math.abs(point.lat - 32.06734063707906) < 1e-8);
    assert.equal(JSON.stringify(point).includes('179509.3125'), false);
  });
});

describe('locateProperty', () => {
  it('uses the parcel centroid and does not call Nominatim when gush and helka exist', async () => {
    const calls: string[] = [];
    const { logger, lines } = captureLogger();
    const result = await locateProperty(
      { id: PROPERTY_ID, address: 'הרצל 1', city: 'תל אביב-יפו', gush: 7103, helka: 43 },
      {
        localities: LOCALITIES,
        logger,
        limit: noWait,
        nominatimLimit: noWait,
        fetch: fetchRouter([
          {
            match: (url) => url.origin === 'https://open.govmap.gov.il',
            respond: (url) => {
              calls.push(url.toString());
              assert.equal(url.searchParams.get('typeNames'), 'opendata:Parcels_ITM');
              assert.equal(url.searchParams.get('CQL_FILTER'), 'GUSH_NUM=7103 AND PARCEL=43');
              assert.equal(url.searchParams.get('access_token'), null);
              return jsonResponse(parcelCollection());
            },
          },
        ]),
      },
    );
    assert.equal(calls.length, 1);
    assert.equal(result.status, 'located');
    if (result.status !== 'located') return;
    assert.equal(result.geoSource, 'parcel');
    assert.equal(result.geoPrecision, 'parcel');
    assert.equal('geometry' in result, false);
    assert.equal(JSON.stringify(lines).includes('179509.3125'), false);
  });

  it('does not fall through to the address when the parcel service fails', async () => {
    let nominatim = 0;
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: 7103, helka: 43 },
      {
        localities: LOCALITIES,
        logger: () => undefined,
        limit: noWait,
        nominatimLimit: noWait,
        fetch: fetchRouter([
          {
            match: (url) => url.origin === 'https://open.govmap.gov.il',
            respond: () => jsonResponse({ message: 'unavailable' }, 503),
          },
          {
            match: () => true,
            respond: () => {
              nominatim += 1;
              return jsonResponse([]);
            },
          },
        ]),
      },
    );
    assert.deepEqual(result, { status: 'retry', reason: 'govmap_http_503' });
    assert.equal(nominatim, 0);
  });

  it('geocodes the address with Nominatim when the parcel is missing, and only inside the city', async () => {
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב', gush: 7103, helka: 43 },
      {
        localities: LOCALITIES,
        logger: () => undefined,
        limit: noWait,
        nominatimLimit: noWait,
        fetch: fetchRouter([
          {
            match: (url) => url.origin === 'https://open.govmap.gov.il',
            respond: () => jsonResponse({ type: 'FeatureCollection', crs: ITM_CRS, features: [] }),
          },
          {
            match: isNominatim,
            respond: (url) => {
              assert.equal(url.pathname, '/search');
              assert.equal(url.searchParams.get('q'), 'הרצל 1, תל אביב');
              assert.equal(url.searchParams.get('countrycodes'), 'il');
              assert.equal(url.searchParams.get('format'), 'jsonv2');
              assert.equal(url.searchParams.get('limit'), '1');
              return jsonResponse(nominatimPlace(34.78, 32.06));
            },
          },
        ]),
      },
    );
    assert.deepEqual(result, {
      status: 'located',
      lat: 32.06,
      lng: 34.78,
      geoSource: 'address',
      geoPrecision: 'street',
    });
  });

  it('never calls a Mapbox host', async () => {
    const hosts = new Set<string>();
    await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב - יפו', gush: 7103, helka: 43 },
      {
        localities: LOCALITIES,
        logger: () => undefined,
        limit: noWait,
        nominatimLimit: noWait,
        fetch: (async (input: RequestInfo | URL) => {
          const url = new URL(String(input));
          hosts.add(url.hostname);
          if (url.hostname === 'open.govmap.gov.il') {
            return jsonResponse({ type: 'FeatureCollection', crs: ITM_CRS, features: [] });
          }
          return jsonResponse([]);
        }) as typeof fetch,
      },
    );
    assert.deepEqual([...hosts].sort(), ['nominatim.openstreetmap.org', 'open.govmap.gov.il']);
  });

  it('flags a point outside the city polygon, in its hole, and keeps a city-level hit inside it', async () => {
    const run = (lng: number, lat: number, rank = 30) =>
      locateProperty(
        { address: 'הרצל 1', city: 'תל אביב-יפו', gush: null, helka: null },
        {
          localities: LOCALITIES,
          logger: () => undefined,
          nominatimLimit: noWait,
          fetch: fetchRouter([{ match: isNominatim, respond: () => jsonResponse(nominatimPlace(lng, lat, rank)) }]),
        },
      );
    assert.deepEqual(await run(35.2, 31.7), { status: 'needs_review', reason: 'address_not_in_city' });
    assert.deepEqual(await run(34.805, 32.105), { status: 'needs_review', reason: 'address_not_in_city' });
    const cityOnly = await run(34.78, 32.08, 16);
    assert.equal(cityOnly.status, 'located');
    if (cityOnly.status === 'located') assert.equal(cityOnly.geoPrecision, 'city');
    assert.deepEqual(await run(34.78, 32.08, 8), { status: 'needs_review', reason: 'address_not_found' });
  });

  it('flags an unknown city without spending a request', async () => {
    let called = 0;
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'חיפה', gush: null, helka: null },
      {
        localities: LOCALITIES,
        logger: () => undefined,
        fetch: (async () => {
          called += 1;
          return jsonResponse([]);
        }) as typeof fetch,
      },
    );
    assert.deepEqual(result, { status: 'needs_review', reason: 'city_unknown' });
    assert.equal(called, 0);
  });

  it('waits for the boundaries file instead of flagging the row', async () => {
    let called = 0;
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'חיפה', gush: null, helka: null },
      {
        localities: null,
        logger: () => undefined,
        fetch: (async () => {
          called += 1;
          return jsonResponse([]);
        }) as typeof fetch,
      },
    );
    assert.deepEqual(result, { status: 'retry', reason: 'missing_locality_boundaries' });
    assert.equal(called, 0);
  });

  it('retries a Nominatim rate limit or block instead of flagging the property, and does not cache it', async () => {
    const cache = createMemoryCache();
    for (const [status, reason] of [
      [429, 'nominatim_rate_limited'],
      [403, 'nominatim_forbidden'],
      [500, 'nominatim_http_500'],
    ] as const) {
      const result = await locateProperty(
        { address: 'הרצל 1', city: 'תל אביב-יפו', gush: null, helka: null },
        {
          localities: LOCALITIES,
          cache,
          logger: () => undefined,
          nominatimLimit: noWait,
          fetch: fetchRouter([{ match: () => true, respond: () => jsonResponse({ error: 'x' }, status) }]),
        },
      );
      assert.deepEqual(result, { status: 'retry', reason });
    }
    assert.equal(cache.size(), 0);
  });

  it('sends an identifying User-Agent and no token', async () => {
    let userAgent: string | null = null;
    await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: null, helka: null },
      {
        localities: LOCALITIES,
        nominatimEmail: 'geo@example.org',
        logger: () => undefined,
        nominatimLimit: noWait,
        fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
          userAgent = new Headers(init?.headers).get('user-agent');
          const url = new URL(String(input));
          assert.equal(url.searchParams.get('email'), 'geo@example.org');
          assert.equal(url.searchParams.get('access_token'), null);
          assert.equal(url.searchParams.get('key'), null);
          return jsonResponse([]);
        }) as typeof fetch,
      },
    );
    assert.match(String(userAgent), /^receiver-assets-geocoder\//);
  });

  it('requests each parcel and each address once, found or not', async () => {
    const cache = createMemoryCache();
    const counts = { govmap: 0, nominatim: 0 };
    const deps = {
      localities: LOCALITIES,
      cache,
      logger: () => undefined,
      limit: noWait,
      nominatimLimit: noWait,
      fetch: fetchRouter([
        {
          match: (url) => url.origin === 'https://open.govmap.gov.il',
          respond: () => {
            counts.govmap += 1;
            return jsonResponse({ type: 'FeatureCollection', crs: ITM_CRS, features: [] });
          },
        },
        {
          match: isNominatim,
          respond: (url) => {
            counts.nominatim += 1;
            return url.searchParams.get('q')?.startsWith('אין')
              ? jsonResponse([])
              : jsonResponse(nominatimPlace(34.78, 32.06));
          },
        },
      ]),
    };
    const first = await locateProperty({ address: 'הרצל 1', city: 'תל אביב-יפו', gush: 1, helka: 2 }, deps);
    // Same parcel, same address with different spacing and punctuation.
    const second = await locateProperty({ address: ' הרצל  1 ', city: 'תל-אביב יפו', gush: 1, helka: 2 }, deps);
    assert.deepEqual(second, first);
    const missA = await locateProperty({ address: 'אין כזה 9', city: 'תל אביב-יפו', gush: null, helka: null }, deps);
    const missB = await locateProperty({ address: 'אין כזה 9', city: 'תל אביב-יפו', gush: null, helka: null }, deps);
    assert.deepEqual(missA, { status: 'needs_review', reason: 'address_not_found' });
    assert.deepEqual(missB, missA);
    assert.deepEqual(counts, { govmap: 1, nominatim: 2 });
    assert.equal(cache.size(), 3);
    assert.equal(addressCacheKey(' הרצל  1 ', 'תל-אביב יפו'), addressCacheKey('הרצל 1', 'תל אביב-יפו'));
  });

  it('keeps going when the cache fails', async () => {
    const { logger, lines } = captureLogger();
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: null, helka: null },
      {
        localities: LOCALITIES,
        cache: {
          get: async () => {
            throw new Error('db down');
          },
          put: async () => {
            throw new Error('db down');
          },
        },
        logger,
        nominatimLimit: noWait,
        fetch: fetchRouter([{ match: isNominatim, respond: () => jsonResponse(nominatimPlace(34.78, 32.06)) }]),
      },
    );
    assert.equal(result.status, 'located');
    assert.equal(lines.filter((line) => line.message === 'geocode.cache_error').length, 2);
  });

  it('does not keep a parcel centroid outside Israel, and does not replace it with an address', async () => {
    let nominatim = 0;
    const far = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: 7103, helka: 43 },
      {
        localities: LOCALITIES,
        logger: () => undefined,
        limit: noWait,
        nominatimLimit: noWait,
        fetch: fetchRouter([
          {
            match: (url) => url.origin === 'https://open.govmap.gov.il',
            respond: () => jsonResponse(parcelCollection(far)),
          },
          {
            match: () => true,
            respond: () => {
              nominatim += 1;
              return jsonResponse([]);
            },
          },
        ]),
      },
    );
    assert.deepEqual(result, { status: 'needs_review', reason: 'parcel_outside_coverage' });
    assert.equal(nominatim, 0);
    assert.equal(JSON.stringify(result).includes('coordinates'), false);
  });

  it('refuses a parcel response whose CRS is not EPSG:2039', () => {
    assert.throws(
      () => parcelPointFromGeoJson(parcelCollection(PARCEL_RING, { properties: { name: 'EPSG:4326' } }), 7103, 43),
      /unexpected_crs/,
    );
  });

  it('matches Hebrew city names as whole words', () => {
    assert.equal(placeNamesMatch('תל אביב', 'תל אביב-יפו'), true);
    assert.equal(placeNamesMatch('באר שבע', 'באר-שבע'), true);
    assert.equal(placeNamesMatch('קריית ים', 'קרית ים'), true);
    assert.equal(placeNamesMatch('פתח תקוה', 'פתח תקווה'), true);
    assert.equal(placeNamesMatch('חיפה', 'ירושלים'), false);
    assert.equal(placeNamesMatch('גן', 'רמת גן'), false);
    assert.equal(placeNamesMatch('יהוד', 'יהודה'), false);
  });

  it('reads Nominatim answers and ranks', () => {
    assert.deepEqual(nominatimHitFromBody(nominatimPlace(34.78, 32.06)), { lat: 32.06, lng: 34.78, precision: 'street' });
    assert.equal(nominatimHitFromBody([]), null);
    assert.equal(nominatimHitFromBody([{ lat: 'x', lon: '1', place_rank: 30 }]), null);
    assert.throws(() => nominatimHitFromBody({ error: 'x' }), /invalid_json/);
    assert.equal(precisionFromRank(30), 'street');
    assert.equal(precisionFromRank(26), 'street');
    assert.equal(precisionFromRank(16), 'city');
    assert.equal(precisionFromRank(12), null);
    const url = new URL(nominatimSearchUrl('הרצל 1', 'חיפה'));
    assert.equal(url.searchParams.get('email'), null);
    assert.equal(url.searchParams.get('accept-language'), 'he');
    assert.equal(govmapParcelUrl(7103, 43).includes('token'), false);
  });

  it('stores cache rows through SQL and skips writes on a dry run', async () => {
    const queries: { text: string; params: unknown[] }[] = [];
    const sql: Queryable = {
      async query(text, params = []) {
        queries.push({ text, params });
        if (text.includes('SELECT')) {
          return { rowCount: 1, rows: [{ found: true, lat: '32.06', lng: '34.78', geo_precision: 'street' }] };
        }
        return { rowCount: 1, rows: [] };
      },
    };
    const cache = createSqlCache(sql);
    assert.deepEqual(await cache.get('nominatim', 'k'), { found: true, lat: 32.06, lng: 34.78, precision: 'street' });
    await cache.put('govmap', '1/2', { found: false });
    assert.equal(queries[1]?.text, INSERT_CACHE_SQL);
    assert.deepEqual(queries[1]?.params, ['govmap', '1/2', false, null, null, null]);
    assert.match(INSERT_CACHE_SQL, /ON CONFLICT \(provider, lookup_key\) DO NOTHING/);

    const readOnly = createSqlCache(sql, { readOnly: true });
    await readOnly.put('nominatim', 'k2', { found: false });
    assert.equal(queries.length, 2);
  });
});

describe('geocodeIngestedProperty', () => {
  it('does not call the network or write when geo_source is manual', async () => {
    const { sql, queries } = scriptedSql({
      row: freshRow({ geo_source: 'manual', lat: 32.1, lng: 34.8 }),
    });
    let called = 0;
    const result = await geocodeIngestedProperty(sql, PROPERTY_ID, {
      localities: LOCALITIES,
      nominatimLimit: noWait,
      logger: () => undefined,
      fetch: (() => {
        called += 1;
        throw new Error('network');
      }) as typeof fetch,
    });
    assert.deepEqual(result, { status: 'skipped', reason: 'manual' });
    assert.equal(called, 0);
    assert.equal(queries.some((query) => query.text.includes('UPDATE')), false);
  });

  it('is idempotent once geocoded_at is set', async () => {
    const { sql, queries } = scriptedSql({
      row: freshRow({
        geo_source: 'address',
        geo_precision: 'street',
        lat: 32.06,
        lng: 34.78,
        geocoded_at: '2026-10-27T00:00:00.000Z',
      }),
    });
    let called = 0;
    const result = await geocodeIngestedProperty(sql, PROPERTY_ID, {
      localities: LOCALITIES,
      nominatimLimit: noWait,
      logger: () => undefined,
      fetch: (async () => {
        called += 1;
        return jsonResponse([]);
      }) as typeof fetch,
    });
    assert.deepEqual(result, { status: 'skipped', reason: 'already_done' });
    assert.equal(called, 0);
    assert.equal(queries.length, 1);
  });

  it('writes the point and the manual-review flag, and never the polygon', async () => {
    const located = scriptedSql({ row: freshRow({ gush: 7103, helka: 43 }) });
    const locatedResult = await geocodeIngestedProperty(located.sql, PROPERTY_ID, {
      localities: LOCALITIES,
      nominatimLimit: noWait,
      logger: () => undefined,
      limit: (run) => run(),
      fetch: fetchRouter([
        {
          match: () => true,
          respond: () => jsonResponse(parcelCollection()),
        },
      ]),
    });
    assert.equal(locatedResult.status, 'located');
    const update = located.queries.find((query) => query.text.includes('UPDATE properties'));
    assert.ok(update);
    assert.match(update.text, /geo_source IS DISTINCT FROM 'manual'/);
    assert.equal(update.params[3], 'parcel');
    assert.equal(update.params[4], 'parcel');
    assert.equal(JSON.stringify(update.params).includes('179509.3125'), false);

    const review = scriptedSql({ row: freshRow() });
    const reviewResult = await geocodeIngestedProperty(review.sql, PROPERTY_ID, {
      localities: LOCALITIES,
      nominatimLimit: noWait,
      logger: () => undefined,
      limit: (run) => run(),
      fetch: fetchRouter([
        {
          match: isNominatim,
          respond: () => jsonResponse([]),
        },
      ]),
    });
    assert.deepEqual(reviewResult, { status: 'needs_review', reason: 'address_not_found' });
    const reviewUpdate = review.queries.find((query) => query.text.includes('UPDATE'));
    assert.deepEqual(reviewUpdate?.params.slice(1), [null, null, null, null]);
  });

  it('does not write a retry or a dry run', async () => {
    const retry = scriptedSql({ row: freshRow({ gush: 1, helka: 2 }) });
    const retryResult = await geocodeIngestedProperty(retry.sql, PROPERTY_ID, {
      localities: LOCALITIES,
      nominatimLimit: noWait,
      logger: () => undefined,
      limit: (run) => run(),
      fetch: fetchRouter([
        {
          match: () => true,
          respond: () => jsonResponse({}, 503),
        },
      ]),
    });
    assert.equal(retryResult.status, 'retry');
    assert.equal(retry.queries.some((query) => query.text.includes('UPDATE')), false);

    const dry = scriptedSql({ row: freshRow() });
    const dryResult = await geocodeIngestedProperty(dry.sql, PROPERTY_ID, {
      localities: LOCALITIES,
      nominatimLimit: noWait,
      dryRun: true,
      logger: () => undefined,
      limit: (run) => run(),
      fetch: fetchRouter([
        {
          match: isNominatim,
          respond: () => jsonResponse(nominatimPlace(34.78, 32.06)),
        },
      ]),
    });
    assert.equal(dryResult.status, 'located');
    assert.equal(dry.queries.some((query) => query.text.includes('UPDATE')), false);
  });

  it('reports a reviewed row the publication guard put back', async () => {
    const { sql } = scriptedSql({ row: freshRow(), written: null });
    const result = await geocodeIngestedProperty(sql, PROPERTY_ID, {
      localities: LOCALITIES,
      nominatimLimit: noWait,
      logger: () => undefined,
      limit: (run) => run(),
      fetch: fetchRouter([
        {
          match: isNominatim,
          respond: () => jsonResponse([]),
        },
      ]),
    });
    assert.deepEqual(result, { status: 'blocked', reason: 'review_guard' });
  });

  it('keeps manual rows out of the pending scan', () => {
    assert.match(LIST_PENDING_SQL, /geo_source IS DISTINCT FROM 'manual'/);
    assert.match(UPDATE_LOCATION_SQL, /geo_source IS DISTINCT FROM 'manual'/);
    assert.equal(geocodeSkipReason({ geoSource: 'manual', lat: null, lng: null, geocodedAt: null }), 'manual');
    assert.equal(
      geocodeSkipReason({ geoSource: null, lat: null, lng: null, geocodedAt: '2026-10-27T00:00:00.000Z' }),
      'already_done',
    );
    assert.equal(geocodeSkipReason({ geoSource: null, lat: null, lng: null, geocodedAt: null }), null);
  });
});

describe('rate limit and cli', () => {
  it('waits between calls and still waits after a failure', async () => {
    let clock = 0;
    const sleeps: number[] = [];
    const limit = createRateLimiter(
      250,
      () => clock,
      async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    );
    await limit(async () => 'first');
    await assert.rejects(limit(async () => Promise.reject(new Error('no'))), /no/);
    await limit(async () => 'third');
    assert.deepEqual(sleeps, [250, 250]);
  });

  it('parses the backfill flags', () => {
    assert.deepEqual(parseGeocodeArgs(['--dry-run', '--limit', '10', '--id', PROPERTY_ID.toUpperCase()]), {
      dryRun: true,
      limit: 10,
      propertyId: PROPERTY_ID,
    });
    assert.throws(() => parseGeocodeArgs(['--limit', '-1']), /non-negative/);
    assert.throws(() => parseGeocodeArgs(['--id', 'not-a-uuid']), /uuid/);
  });
});
