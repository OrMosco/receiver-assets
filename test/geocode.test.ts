import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { geometryCentroid } from '../src/geocode/centroid.ts';
import { parseGeocodeArgs } from '../src/geocode/cli.ts';
import {
  govmapParcelAtPointUrl,
  govmapParcelUrl,
  isEpsg2039,
  parcelAtPointFromGeoJson,
  parcelPointFromGeoJson,
} from '../src/geocode/govmap.ts';
import { addressCacheKey, createMemoryCache, createSqlCache, INSERT_CACHE_SQL } from '../src/geocode/cache.ts';
import { geocodeIngestedProperty } from '../src/geocode/ingest.ts';
import { isPlausibleIsrael, itmToWgs84, wgs84ToItm } from '../src/geocode/itm.ts';
import { locateProperty } from '../src/geocode/locate.ts';
import { placeNamesMatch } from '../src/geocode/names.ts';
import { nominatimHitFromBody, nominatimSearchUrl } from '../src/geocode/nominatim.ts';
import { LIST_PENDING_SQL, UPDATE_LOCATION_SQL, type Queryable } from '../src/geocode/persist.ts';
import { createRateLimiter } from '../src/geocode/rate-limit.ts';
import { geocodeSkipReason, isParcelUpgrade, type LogFields, type Logger } from '../src/geocode/types.ts';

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
    parcel_source: null,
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

/** An ITM point inside PARCEL_RING, and the same point in WGS84, as Nominatim would return it. */
const HOUSE_ITM = { x: 179505, y: 663865 };
const HOUSE = itmToWgs84(HOUSE_ITM.x, HOUSE_ITM.y);

function nominatimPlace(lng: number, lat: number, rank = 30, localities: Record<string, string> = { city: 'תל אביב-יפו' }) {
  return [{ lat: String(lat), lon: String(lng), place_rank: rank, address: { ...localities, country: 'ישראל' } }];
}

const isGovmapParcel = (url: URL) => url.origin === 'https://open.govmap.gov.il' && url.searchParams.has('CQL_FILTER');
const isGovmapPoint = (url: URL) => url.origin === 'https://open.govmap.gov.il' && url.searchParams.has('bbox');
const isNominatim = (url: URL) => url.origin === 'https://nominatim.openstreetmap.org';
const emptyParcels = () => jsonResponse({ type: 'FeatureCollection', crs: ITM_CRS, features: [] });

/** Nominatim finds the house; the point query finds parcel 7103/43 under it. */
function addressRouter(counts: Record<string, number> = {}, overrides: { nominatim?: () => Response; point?: () => Response } = {}) {
  const bump = (key: string) => {
    counts[key] = (counts[key] ?? 0) + 1;
  };
  return fetchRouter([
    {
      match: isGovmapParcel,
      respond: () => {
        bump('parcel');
        return emptyParcels();
      },
    },
    {
      match: isNominatim,
      respond: () => {
        bump('nominatim');
        return overrides.nominatim?.() ?? jsonResponse(nominatimPlace(HOUSE.lng, HOUSE.lat));
      },
    },
    {
      match: isGovmapPoint,
      respond: () => {
        bump('point');
        return overrides.point?.() ?? jsonResponse(parcelCollection());
      },
    },
  ]);
}

const addressOnly = { address: 'הרצל 1', city: 'תל אביב-יפו', gush: null, helka: null };

describe('locateProperty', () => {
  it('uses the listing parcel centroid and calls nothing else', async () => {
    const counts: Record<string, number> = {};
    const { logger, lines } = captureLogger();
    const result = await locateProperty(
      { id: PROPERTY_ID, address: 'הרצל 1', city: 'תל אביב-יפו', gush: 7103, helka: 43 },
      {
        logger,
        limit: noWait,
        nominatimLimit: noWait,
        fetch: fetchRouter([
          {
            match: isGovmapParcel,
            respond: (url) => {
              counts.parcel = (counts.parcel ?? 0) + 1;
              assert.equal(url.searchParams.get('typeNames'), 'opendata:Parcels_ITM');
              assert.equal(url.searchParams.get('CQL_FILTER'), 'GUSH_NUM=7103 AND PARCEL=43');
              return jsonResponse(parcelCollection());
            },
          },
        ]),
      },
    );
    assert.deepEqual(counts, { parcel: 1 });
    assert.equal(result.status, 'located');
    if (result.status !== 'located') return;
    assert.equal(result.geoSource, 'parcel');
    assert.equal(result.geoPrecision, 'parcel');
    assert.equal(result.derivedParcel, undefined);
    assert.equal('geometry' in result, false);
    assert.equal(JSON.stringify(lines).includes('179509.3125'), false);
  });

  it('finds the block and parcel from an address: house point, then the parcel under it', async () => {
    const counts: Record<string, number> = {};
    const result = await locateProperty(addressOnly, {
      logger: () => undefined,
      limit: noWait,
      nominatimLimit: noWait,
      fetch: fetchRouter([
        {
          match: isNominatim,
          respond: (url) => {
            counts.nominatim = (counts.nominatim ?? 0) + 1;
            assert.equal(url.pathname, '/search');
            assert.equal(url.searchParams.get('q'), 'הרצל 1, תל אביב-יפו');
            assert.equal(url.searchParams.get('countrycodes'), 'il');
            assert.equal(url.searchParams.get('addressdetails'), '1');
            return jsonResponse(nominatimPlace(HOUSE.lng, HOUSE.lat));
          },
        },
        {
          match: isGovmapPoint,
          respond: (url) => {
            counts.point = (counts.point ?? 0) + 1;
            assert.match(url.searchParams.get('bbox') ?? '', /,EPSG:2039$/);
            return jsonResponse(parcelCollection());
          },
        },
      ]),
    });
    assert.deepEqual(counts, { nominatim: 1, point: 1 });
    assert.equal(result.status, 'located');
    if (result.status !== 'located') return;
    assert.equal(result.geoSource, 'address');
    assert.equal(result.geoPrecision, 'parcel');
    assert.deepEqual(result.derivedParcel, { gush: 7103, helka: 43 });
    const centroid = parcelPointFromGeoJson(parcelCollection(), 7103, 43);
    assert.equal(result.lat, centroid?.lat);
  });

  it('falls back to the address when the listing parcel is not in the cadastre', async () => {
    const counts: Record<string, number> = {};
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: 1, helka: 2 },
      { logger: () => undefined, limit: noWait, nominatimLimit: noWait, fetch: addressRouter(counts) },
    );
    assert.deepEqual(counts, { parcel: 1, nominatim: 1, point: 1 });
    assert.equal(result.status, 'located');
    if (result.status === 'located') assert.deepEqual(result.derivedParcel, { gush: 7103, helka: 43 });
  });

  it('uses the house point when no parcel is under it', async () => {
    const result = await locateProperty(addressOnly, {
      logger: () => undefined,
      limit: noWait,
      nominatimLimit: noWait,
      fetch: addressRouter({}, { point: emptyParcels }),
    });
    assert.equal(result.status, 'located');
    if (result.status !== 'located') return;
    assert.equal(result.geoPrecision, 'street');
    assert.equal(result.derivedParcel, undefined);
    assert.equal(result.lat, HOUSE.lat);
  });

  it('leaves a property without a location when nothing reliable is found', async () => {
    const run = (input: typeof addressOnly | { address: string; city: string; gush: number | null; helka: number | null }, nominatim?: () => Response) =>
      locateProperty(input, {
        logger: () => undefined,
        limit: noWait,
        nominatimLimit: noWait,
        fetch: addressRouter({}, nominatim ? { nominatim } : {}),
      });
    assert.deepEqual(await run({ ...addressOnly, address: ' ' }), { status: 'unlocated', reason: 'no_address' });
    assert.deepEqual(await run({ address: '', city: '', gush: 1, helka: 2 }), {
      status: 'unlocated',
      reason: 'parcel_not_found',
    });
    assert.deepEqual(await run(addressOnly, () => jsonResponse([])), { status: 'unlocated', reason: 'address_not_found' });
    assert.deepEqual(await run(addressOnly, () => jsonResponse(nominatimPlace(HOUSE.lng, HOUSE.lat, 26))), {
      status: 'unlocated',
      reason: 'address_not_precise',
    });
    assert.deepEqual(
      await run(addressOnly, () => jsonResponse(nominatimPlace(HOUSE.lng, HOUSE.lat, 30, { city: 'חיפה' }))),
      { status: 'unlocated', reason: 'address_not_in_city' },
    );
    assert.deepEqual(await run(addressOnly, () => jsonResponse(nominatimPlace(2, 48))), {
      status: 'unlocated',
      reason: 'address_not_found',
    });
  });

  it('accepts the city from town, village, or a spelling variant', async () => {
    for (const localities of [{ town: 'קריית ים' }, { village: 'קרית ים' }] as Record<string, string>[]) {
      const result = await locateProperty(
        { address: 'הרצל 1', city: 'קרית-ים', gush: null, helka: null },
        {
          logger: () => undefined,
          limit: noWait,
          nominatimLimit: noWait,
          fetch: addressRouter({}, { nominatim: () => jsonResponse(nominatimPlace(HOUSE.lng, HOUSE.lat, 30, localities)) }),
        },
      );
      assert.equal(result.status, 'located');
    }
  });

  it('does not fall through to the address when the parcel service fails', async () => {
    const counts: Record<string, number> = {};
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: 7103, helka: 43 },
      {
        logger: () => undefined,
        limit: noWait,
        nominatimLimit: noWait,
        fetch: fetchRouter([
          { match: isGovmapParcel, respond: () => jsonResponse({ message: 'unavailable' }, 503) },
          {
            match: () => true,
            respond: () => {
              counts.other = 1;
              return jsonResponse([]);
            },
          },
        ]),
      },
    );
    assert.deepEqual(result, { status: 'retry', reason: 'govmap_http_503' });
    assert.deepEqual(counts, {});
  });

  it('retries a Nominatim rate limit or block, and caches neither', async () => {
    const cache = createMemoryCache();
    for (const [status, reason] of [
      [429, 'nominatim_rate_limited'],
      [403, 'nominatim_forbidden'],
      [500, 'nominatim_http_500'],
    ] as const) {
      const result = await locateProperty(addressOnly, {
        cache,
        logger: () => undefined,
        nominatimLimit: noWait,
        fetch: fetchRouter([{ match: () => true, respond: () => jsonResponse({ error: 'x' }, status) }]),
      });
      assert.deepEqual(result, { status: 'retry', reason });
    }
    assert.equal(cache.size(), 0);
  });

  it('sends an identifying User-Agent and no token, and never calls Mapbox', async () => {
    const hosts = new Set<string>();
    let userAgent: string | null = null;
    await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: 1, helka: 2 },
      {
        nominatimEmail: 'geo@example.org',
        logger: () => undefined,
        limit: noWait,
        nominatimLimit: noWait,
        fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(String(input));
          hosts.add(url.hostname);
          assert.equal(url.searchParams.get('access_token'), null);
          if (isNominatim(url)) {
            userAgent = new Headers(init?.headers).get('user-agent');
            assert.equal(url.searchParams.get('email'), 'geo@example.org');
            return jsonResponse(nominatimPlace(HOUSE.lng, HOUSE.lat));
          }
          return isGovmapPoint(url) ? jsonResponse(parcelCollection()) : emptyParcels();
        }) as typeof fetch,
      },
    );
    assert.match(String(userAgent), /^receiver-assets-geocoder\//);
    assert.deepEqual([...hosts].sort(), ['nominatim.openstreetmap.org', 'open.govmap.gov.il']);
  });

  it('requests each parcel, address, and point once, found or not', async () => {
    const cache = createMemoryCache();
    const counts: Record<string, number> = {};
    const deps = { cache, logger: () => undefined, limit: noWait, nominatimLimit: noWait, fetch: addressRouter(counts) };
    const first = await locateProperty({ address: 'הרצל 1', city: 'תל אביב-יפו', gush: 1, helka: 2 }, deps);
    const second = await locateProperty({ address: ' הרצל  1 ', city: 'תל-אביב יפו', gush: 1, helka: 2 }, deps);
    assert.equal(first.status, 'located');
    assert.deepEqual(second, first);
    assert.deepEqual(counts, { parcel: 1, nominatim: 1, point: 1 });
    assert.equal(cache.size(), 3);
    assert.equal(addressCacheKey(' הרצל  1 ', 'תל-אביב יפו'), addressCacheKey('הרצל 1', 'תל אביב-יפו'));

    const missCounts: Record<string, number> = {};
    const missDeps = {
      ...deps,
      fetch: addressRouter(missCounts, { nominatim: () => jsonResponse([]) }),
    };
    await locateProperty({ ...addressOnly, address: 'אין כזה 9' }, missDeps);
    await locateProperty({ ...addressOnly, address: 'אין כזה 9' }, missDeps);
    assert.deepEqual(missCounts, { nominatim: 1 });
  });

  it('keeps going when the cache fails', async () => {
    const { logger, lines } = captureLogger();
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: 7103, helka: 43 },
      {
        cache: {
          get: async () => {
            throw new Error('db down');
          },
          put: async () => {
            throw new Error('db down');
          },
        },
        logger,
        limit: noWait,
        fetch: fetchRouter([{ match: () => true, respond: () => jsonResponse(parcelCollection()) }]),
      },
    );
    assert.equal(result.status, 'located');
    assert.equal(lines.filter((line) => line.message === 'geocode.cache_error').length, 2);
  });

  it('does not keep a parcel centroid outside Israel', async () => {
    const far = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];
    const result = await locateProperty(
      { address: '', city: 'חיפה', gush: 7103, helka: 43 },
      {
        logger: () => undefined,
        limit: noWait,
        fetch: fetchRouter([{ match: () => true, respond: () => jsonResponse(parcelCollection(far)) }]),
      },
    );
    assert.deepEqual(result, { status: 'unlocated', reason: 'parcel_outside_coverage' });
    assert.equal(JSON.stringify(result).includes('coordinates'), false);
  });

  it('picks only the parcel whose polygon contains the point', () => {
    assert.deepEqual(
      parcelAtPointFromGeoJson(parcelCollection(), HOUSE_ITM.x, HOUSE_ITM.y)?.helka,
      43,
    );
    assert.equal(parcelAtPointFromGeoJson(parcelCollection(), 179530, 663865), null);
    assert.throws(
      () => parcelAtPointFromGeoJson(parcelCollection(PARCEL_RING, { properties: { name: 'EPSG:4326' } }), 1, 1),
      /unexpected_crs/,
    );
    const round = wgs84ToItm(HOUSE.lng, HOUSE.lat);
    assert.ok(Math.abs(round.x - HOUSE_ITM.x) < 0.01 && Math.abs(round.y - HOUSE_ITM.y) < 0.01);
    assert.match(govmapParcelAtPointUrl(HOUSE_ITM.x, HOUSE_ITM.y), /bbox=179504\.00%2C663864\.00%2C179506\.00%2C663866\.00%2CEPSG%3A2039/);
  });

  it('refuses a parcel response whose CRS is not EPSG:2039', () => {
    assert.throws(
      () => parcelPointFromGeoJson(parcelCollection(PARCEL_RING, { properties: { name: 'EPSG:4326' } }), 7103, 43),
      /unexpected_crs/,
    );
    assert.equal(govmapParcelUrl(7103, 43).includes('token'), false);
  });

  it('reads Nominatim answers and matches Hebrew city names', () => {
    assert.deepEqual(nominatimHitFromBody(nominatimPlace(34.78, 32.06, 30, { city: 'חיפה', suburb: 'הדר' })), {
      lat: 32.06,
      lng: 34.78,
      rank: 30,
      localities: ['חיפה', 'הדר'],
    });
    assert.equal(nominatimHitFromBody([]), null);
    assert.throws(() => nominatimHitFromBody({ error: 'x' }), /invalid_json/);
    assert.equal(new URL(nominatimSearchUrl('הרצל 1', 'חיפה')).searchParams.get('email'), null);
    assert.equal(placeNamesMatch('תל אביב', 'תל אביב-יפו'), true);
    assert.equal(placeNamesMatch('באר שבע', 'באר-שבע'), true);
    assert.equal(placeNamesMatch('קריית ים', 'קרית ים'), true);
    assert.equal(placeNamesMatch('פתח תקוה', 'פתח תקווה'), true);
    assert.equal(placeNamesMatch('גן', 'רמת גן'), false);
    assert.equal(placeNamesMatch('יהוד', 'יהודה'), false);
  });

  it('stores cache rows through SQL and skips writes on a dry run', async () => {
    const queries: { text: string; params: unknown[] }[] = [];
    const sql: Queryable = {
      async query(text, params = []) {
        queries.push({ text, params });
        if (text.includes('SELECT')) {
          return { rowCount: 1, rows: [{ found: true, lat: '32.06', lng: '34.78', details: { gush: 1, helka: 2 } }] };
        }
        return { rowCount: 1, rows: [] };
      },
    };
    const cache = createSqlCache(sql);
    assert.deepEqual(await cache.get('govmap_point', '1,2'), {
      found: true,
      lat: 32.06,
      lng: 34.78,
      details: { gush: 1, helka: 2 },
    });
    await cache.put('govmap', '1/2', { found: false });
    assert.equal(queries[1]?.text, INSERT_CACHE_SQL);
    assert.deepEqual(queries[1]?.params, ['govmap', '1/2', false, null, null, null]);
    await cache.put('nominatim', 'k', { found: true, lat: 1, lng: 2, details: { rank: 30 } });
    assert.deepEqual(queries[2]?.params, ['nominatim', 'k', true, 1, 2, '{"rank":30}']);

    const readOnly = createSqlCache(sql, { readOnly: true });
    await readOnly.put('govmap', '3/4', { found: false });
    assert.equal(queries.length, 3);
  });
});

describe('geocodeIngestedProperty', () => {
  const deps = (fetchImpl: typeof fetch, extra: Record<string, unknown> = {}) => ({
    logger: () => undefined,
    limit: noWait,
    nominatimLimit: noWait,
    fetch: fetchImpl,
    ...extra,
  });
  const updateOf = (queries: { text: string; params: unknown[] }[]) =>
    queries.find((query) => query.text.includes('UPDATE properties'));

  it('does not call the network or write when geo_source is manual', async () => {
    const { sql, queries } = scriptedSql({ row: freshRow({ geo_source: 'manual', lat: 32.1, lng: 34.8 }) });
    let called = 0;
    const result = await geocodeIngestedProperty(
      sql,
      PROPERTY_ID,
      deps((() => {
        called += 1;
        throw new Error('network');
      }) as typeof fetch),
    );
    assert.deepEqual(result, { status: 'skipped', reason: 'manual' });
    assert.equal(called, 0);
    assert.equal(updateOf(queries), undefined);
  });

  it('leaves a row that already has a point', async () => {
    const { sql, queries } = scriptedSql({
      row: freshRow({ gush: 7103, helka: 43, geo_source: 'parcel', lat: 32.06, lng: 34.78, geocoded_at: '2026-10-27T00:00:00.000Z' }),
    });
    let called = 0;
    const result = await geocodeIngestedProperty(
      sql,
      PROPERTY_ID,
      deps((async () => {
        called += 1;
        return jsonResponse([]);
      }) as typeof fetch),
    );
    assert.deepEqual(result, { status: 'skipped', reason: 'already_done' });
    assert.equal(called, 0);
    assert.equal(queries.length, 1);
  });

  it('writes a parcel point without touching gush and helka', async () => {
    const { sql, queries } = scriptedSql({ row: freshRow({ gush: 7103, helka: 43 }) });
    const result = await geocodeIngestedProperty(
      sql,
      PROPERTY_ID,
      deps(fetchRouter([{ match: () => true, respond: () => jsonResponse(parcelCollection()) }])),
    );
    assert.equal(result.status, 'located');
    const update = updateOf(queries);
    assert.ok(update);
    assert.match(update.text, /geo_source IS DISTINCT FROM 'manual'/);
    assert.deepEqual(update.params.slice(3), ['parcel', 'parcel', null, null]);
    assert.equal(JSON.stringify(update.params).includes('179509.3125'), false);
  });

  it('writes the point and the block and parcel found from the address', async () => {
    const { sql, queries } = scriptedSql({ row: freshRow() });
    const result = await geocodeIngestedProperty(sql, PROPERTY_ID, deps(addressRouter()));
    assert.equal(result.status, 'located');
    const update = updateOf(queries);
    assert.ok(update);
    assert.deepEqual(update.params.slice(3), ['address', 'parcel', 7103, 43]);
    assert.match(update.text, /gush IS NULL AND helka IS NULL THEN \$6::integer ELSE gush END/);
    assert.match(update.text, /THEN 'address'/);
  });

  it('writes nothing when there is no location, an error, or a dry run', async () => {
    const unlocated = scriptedSql({ row: freshRow() });
    const unlocatedResult = await geocodeIngestedProperty(
      unlocated.sql,
      PROPERTY_ID,
      deps(addressRouter({}, { nominatim: () => jsonResponse([]) })),
    );
    assert.deepEqual(unlocatedResult, { status: 'unlocated', reason: 'address_not_found' });
    assert.equal(updateOf(unlocated.queries), undefined);

    const retry = scriptedSql({ row: freshRow({ gush: 1, helka: 2 }) });
    const retryResult = await geocodeIngestedProperty(
      retry.sql,
      PROPERTY_ID,
      deps(fetchRouter([{ match: () => true, respond: () => jsonResponse({}, 503) }])),
    );
    assert.equal(retryResult.status, 'retry');
    assert.equal(updateOf(retry.queries), undefined);

    const dry = scriptedSql({ row: freshRow({ gush: 7103, helka: 43 }) });
    const dryResult = await geocodeIngestedProperty(
      dry.sql,
      PROPERTY_ID,
      deps(fetchRouter([{ match: () => true, respond: () => jsonResponse(parcelCollection()) }]), { dryRun: true }),
    );
    assert.equal(dryResult.status, 'located');
    assert.equal(updateOf(dry.queries), undefined);
  });

  it('moves an address point to the listing parcel once documents bring it', async () => {
    const upgradeRow = freshRow({
      gush: 7103,
      helka: 43,
      parcel_source: null,
      geo_source: 'address',
      geo_precision: 'street',
      lat: 32.06,
      lng: 34.78,
      geocoded_at: '2026-10-27T00:00:00.000Z',
    });
    const moved = scriptedSql({ row: upgradeRow });
    const movedResult = await geocodeIngestedProperty(
      moved.sql,
      PROPERTY_ID,
      deps(fetchRouter([{ match: () => true, respond: () => jsonResponse(parcelCollection()) }])),
    );
    assert.equal(movedResult.status, 'located');
    assert.deepEqual(updateOf(moved.queries)?.params.slice(3), ['parcel', 'parcel', null, null]);

    // The parcel is not in the cadastre: the address answer is not rewritten every run.
    const kept = scriptedSql({ row: upgradeRow });
    const keptResult = await geocodeIngestedProperty(kept.sql, PROPERTY_ID, deps(addressRouter()));
    assert.deepEqual(keptResult, { status: 'skipped', reason: 'already_done' });
    assert.equal(updateOf(kept.queries), undefined);
  });

  it('reports a reviewed row the publication guard put back', async () => {
    const { sql } = scriptedSql({ row: freshRow({ gush: 7103, helka: 43 }), written: null });
    const result = await geocodeIngestedProperty(
      sql,
      PROPERTY_ID,
      deps(fetchRouter([{ match: () => true, respond: () => jsonResponse(parcelCollection()) }])),
    );
    assert.deepEqual(result, { status: 'blocked', reason: 'review_guard' });
  });

  it('scans rows without a point, and address points that can move to their own parcel', () => {
    assert.match(LIST_PENDING_SQL, /geo_source IS DISTINCT FROM 'manual'/);
    assert.match(LIST_PENDING_SQL, /lat IS NULL AND lng IS NULL/);
    assert.match(LIST_PENDING_SQL, /geo_source = 'address'\s+AND parcel_source IS NULL/);
    assert.match(UPDATE_LOCATION_SQL, /geo_source IS DISTINCT FROM 'manual'/);
    const base = { geoSource: null, parcelSource: null, gush: null, helka: null, lat: null, lng: null };
    assert.equal(geocodeSkipReason({ ...base, geoSource: 'manual' }), 'manual');
    assert.equal(geocodeSkipReason(base), null);
    assert.equal(geocodeSkipReason({ ...base, geoSource: 'parcel', gush: 1, helka: 2, lat: 32, lng: 34 }), 'already_done');
    const derived = { ...base, geoSource: 'address', parcelSource: 'address', gush: 1, helka: 2, lat: 32, lng: 34 };
    assert.equal(geocodeSkipReason(derived), 'already_done');
    assert.equal(isParcelUpgrade(derived), false);
    assert.equal(isParcelUpgrade({ ...derived, parcelSource: null }), true);
    assert.equal(geocodeSkipReason({ ...derived, parcelSource: null }), null);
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
