import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { geometryCentroid } from '../src/geocode/centroid.ts';
import { parseGeocodeArgs } from '../src/geocode/cli.ts';
import { govmapParcelUrl, isEpsg2039, parcelPointFromGeoJson } from '../src/geocode/govmap.ts';
import { geocodeIngestedProperty } from '../src/geocode/ingest.ts';
import { isPlausibleIsrael, itmToWgs84 } from '../src/geocode/itm.ts';
import { locateProperty } from '../src/geocode/locate.ts';
import {
  mapboxForwardUrl,
  placeNamesMatch,
  pointInsideBbox,
} from '../src/geocode/mapbox.ts';
import { LIST_PENDING_SQL, UPDATE_LOCATION_SQL, type Queryable } from '../src/geocode/persist.ts';
import { createRateLimiter } from '../src/geocode/rate-limit.ts';
import { geocodeSkipReason, type LogFields, type Logger } from '../src/geocode/types.ts';

const TOKEN = 'pk.test-token-should-not-leak';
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

function addressFeature(lng: number, lat: number, featureType = 'address') {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lng, lat] },
    properties: {
      feature_type: featureType,
      name: featureType === 'address' ? 'הרצל 1' : 'תל אביב-יפו',
      coordinates: { longitude: lng, latitude: lat, accuracy: featureType === 'address' ? 'rooftop' : 'approximate' },
      context: { place: { name: 'תל אביב-יפו' } },
    },
  };
}

function cityFeature() {
  return {
    type: 'Feature',
    bbox: [34.74, 32.03, 34.85, 32.15],
    geometry: { type: 'Point', coordinates: [34.78, 32.08] },
    properties: {
      feature_type: 'place',
      name: 'תל אביב-יפו',
      coordinates: { longitude: 34.78, latitude: 32.08 },
    },
  };
}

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
  it('uses the parcel centroid and does not call Mapbox when gush and helka exist', async () => {
    const calls: string[] = [];
    const { logger, lines } = captureLogger();
    const result = await locateProperty(
      { id: PROPERTY_ID, address: 'הרצל 1', city: 'תל אביב-יפו', gush: 7103, helka: 43 },
      {
        mapboxToken: TOKEN,
        logger,
        limit: (run) => run(),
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
    assert.equal(JSON.stringify(lines).includes(TOKEN), false);
    assert.equal(JSON.stringify(lines).includes('179509.3125'), false);
  });

  it('does not fall through to Mapbox when the parcel service fails', async () => {
    let mapbox = 0;
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: 7103, helka: 43 },
      {
        mapboxToken: TOKEN,
        logger: () => undefined,
        limit: (run) => run(),
        fetch: fetchRouter([
          {
            match: (url) => url.origin === 'https://open.govmap.gov.il',
            respond: () => jsonResponse({ message: 'unavailable' }, 503),
          },
          {
            match: () => true,
            respond: () => {
              mapbox += 1;
              return jsonResponse({ features: [] });
            },
          },
        ]),
      },
    );
    assert.equal(result.status, 'retry');
    assert.equal(mapbox, 0);
  });

  it('geocodes the address when the parcel is missing, and only inside the city', async () => {
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב', gush: 7103, helka: 43 },
      {
        mapboxToken: TOKEN,
        logger: () => undefined,
        limit: (run) => run(),
        fetch: fetchRouter([
          {
            match: (url) => url.origin === 'https://open.govmap.gov.il',
            respond: () => jsonResponse({ type: 'FeatureCollection', crs: ITM_CRS, features: [] }),
          },
          {
            match: (url) => url.origin === 'https://api.mapbox.com' && url.searchParams.get('types') === null,
            respond: (url) => {
              assert.equal(url.searchParams.get('access_token'), TOKEN);
              assert.equal(url.searchParams.get('country'), 'il');
              assert.equal(url.searchParams.get('permanent'), 'true');
              assert.equal(url.searchParams.get('language'), 'he');
              return jsonResponse({ type: 'FeatureCollection', features: [addressFeature(34.78, 32.06)] });
            },
          },
          {
            match: (url) => url.searchParams.get('types') === 'place,locality',
            respond: () => jsonResponse({ type: 'FeatureCollection', features: [cityFeature()] }),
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

  it('flags a point outside the city and a city-only hit inside it', async () => {
    const outside = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: null, helka: null },
      {
        mapboxToken: TOKEN,
        logger: () => undefined,
        limit: (run) => run(),
        fetch: fetchRouter([
          {
            match: (url) => url.searchParams.get('types') === null,
            respond: () => jsonResponse({ features: [addressFeature(35.2, 31.7)] }),
          },
          {
            match: () => true,
            respond: () => jsonResponse({ features: [cityFeature()] }),
          },
        ]),
      },
    );
    assert.deepEqual(outside, { status: 'needs_review', reason: 'address_not_in_city' });

    const cityOnly = await locateProperty(
      { address: 'הרצל 1', city: 'תל אביב-יפו', gush: null, helka: null },
      {
        mapboxToken: TOKEN,
        logger: () => undefined,
        limit: (run) => run(),
        fetch: fetchRouter([
          {
            match: (url) => url.searchParams.get('types') === null,
            respond: () => jsonResponse({ features: [addressFeature(34.78, 32.08, 'place')] }),
          },
          {
            match: () => true,
            respond: () => jsonResponse({ features: [cityFeature()] }),
          },
        ]),
      },
    );
    assert.equal(cityOnly.status, 'located');
    if (cityOnly.status === 'located') assert.equal(cityOnly.geoPrecision, 'city');
  });

  it('retries without a token instead of flagging the row', async () => {
    let called = 0;
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'חיפה', gush: null, helka: null },
      {
        mapboxToken: null,
        logger: () => undefined,
        fetch: (async () => {
          called += 1;
          return jsonResponse({ features: [] });
        }) as typeof fetch,
      },
    );
    assert.deepEqual(result, { status: 'retry', reason: 'missing_mapbox_token' });
    assert.equal(called, 0);
  });

  it('retries a rejected Mapbox token instead of flagging the property', async () => {
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'חיפה', gush: null, helka: null },
      {
        mapboxToken: TOKEN,
        logger: () => undefined,
        limit: (run) => run(),
        fetch: fetchRouter([
          {
            match: () => true,
            respond: () => jsonResponse({ message: 'Not Authorized' }, 401),
          },
        ]),
      },
    );
    assert.deepEqual(result, { status: 'retry', reason: 'mapbox_unauthorized' });
    assert.equal(JSON.stringify(result).includes(TOKEN), false);
  });

  it('does not keep a parcel centroid outside Israel, and does not replace it with an address', async () => {
    let mapbox = 0;
    const far = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];
    const result = await locateProperty(
      { address: 'הרצל 1', city: 'חיפה', gush: 7103, helka: 43 },
      {
        mapboxToken: TOKEN,
        logger: () => undefined,
        limit: (run) => run(),
        fetch: fetchRouter([
          {
            match: (url) => url.origin === 'https://open.govmap.gov.il',
            respond: () => jsonResponse(parcelCollection(far)),
          },
          {
            match: () => true,
            respond: () => {
              mapbox += 1;
              return jsonResponse({ features: [] });
            },
          },
        ]),
      },
    );
    assert.deepEqual(result, { status: 'needs_review', reason: 'parcel_outside_coverage' });
    assert.equal(mapbox, 0);
    assert.equal(JSON.stringify(result).includes('coordinates'), false);
  });

  it('refuses a parcel response whose CRS is not EPSG:2039', () => {
    assert.throws(
      () => parcelPointFromGeoJson(parcelCollection(PARCEL_RING, { properties: { name: 'EPSG:4326' } }), 7103, 43),
      /unexpected_crs/,
    );
  });

  it('matches a hyphenated Hebrew city name and a bounding box', () => {
    assert.equal(placeNamesMatch('תל אביב', 'תל אביב-יפו'), true);
    assert.equal(placeNamesMatch('באר שבע', 'באר-שבע'), true);
    assert.equal(placeNamesMatch('חיפה', 'ירושלים'), false);
    assert.equal(placeNamesMatch('גן', 'רמת גן'), false);
    assert.equal(pointInsideBbox(34.78, 32.08, [34.74, 32.03, 34.85, 32.15]), true);
    assert.equal(pointInsideBbox(35.2, 31.7, [34.74, 32.03, 34.85, 32.15]), false);
    const url = new URL(mapboxForwardUrl('חיפה', TOKEN, { limit: 5, types: 'place,locality' }));
    assert.equal(url.searchParams.get('permanent'), 'true');
    assert.equal(govmapParcelUrl(7103, 43).includes(TOKEN), false);
  });
});

describe('geocodeIngestedProperty', () => {
  it('does not call the network or write when geo_source is manual', async () => {
    const { sql, queries } = scriptedSql({
      row: freshRow({ geo_source: 'manual', lat: 32.1, lng: 34.8 }),
    });
    let called = 0;
    const result = await geocodeIngestedProperty(sql, PROPERTY_ID, {
      mapboxToken: TOKEN,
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
      mapboxToken: TOKEN,
      logger: () => undefined,
      fetch: (async () => {
        called += 1;
        return jsonResponse({ features: [] });
      }) as typeof fetch,
    });
    assert.deepEqual(result, { status: 'skipped', reason: 'already_done' });
    assert.equal(called, 0);
    assert.equal(queries.length, 1);
  });

  it('writes the point and the manual-review flag, and never the polygon', async () => {
    const located = scriptedSql({ row: freshRow({ gush: 7103, helka: 43 }) });
    const locatedResult = await geocodeIngestedProperty(located.sql, PROPERTY_ID, {
      mapboxToken: TOKEN,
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
      mapboxToken: TOKEN,
      logger: () => undefined,
      limit: (run) => run(),
      fetch: fetchRouter([
        {
          match: (url) => url.searchParams.get('types') === null,
          respond: () => jsonResponse({ features: [] }),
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
      mapboxToken: null,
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
      mapboxToken: TOKEN,
      dryRun: true,
      logger: () => undefined,
      limit: (run) => run(),
      fetch: fetchRouter([
        {
          match: (url) => url.searchParams.get('types') === null,
          respond: () => jsonResponse({ features: [addressFeature(34.78, 32.06)] }),
        },
        {
          match: () => true,
          respond: () => jsonResponse({ features: [cityFeature()] }),
        },
      ]),
    });
    assert.equal(dryResult.status, 'located');
    assert.equal(dry.queries.some((query) => query.text.includes('UPDATE')), false);
  });

  it('reports a reviewed row the publication guard put back', async () => {
    const { sql } = scriptedSql({ row: freshRow(), written: null });
    const result = await geocodeIngestedProperty(sql, PROPERTY_ID, {
      mapboxToken: TOKEN,
      logger: () => undefined,
      limit: (run) => run(),
      fetch: fetchRouter([
        {
          match: (url) => url.searchParams.get('types') === null,
          respond: () => jsonResponse({ features: [] }),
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
