import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  findLocality,
  loadLocalities,
  parseLocalityFile,
  pointInLocality,
  pointInRing,
  type Locality,
  type Ring,
} from '../src/geocode/localities.ts';
import { buildLocalityFile } from '../src/geocode/localities-build.ts';

const square = (west: number, south: number, east: number, north: number): Ring => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south],
];

function locality(name: string, ring: Ring, names: string[] = []): Locality {
  return { name, names: [name, ...names], bbox: [ring[0]![0], ring[0]![1], ring[2]![0], ring[2]![1]], polygons: [[ring]] };
}

const RAMAT_GAN = locality('רמת גן', square(34.8, 32.06, 34.84, 32.1), ['Ramat Gan']);
const GIVATAYIM = locality('גבעתיים', square(34.8, 32.06, 34.82, 32.08));
const KIRYAT_YAM = locality('קרית ים', square(35.06, 32.83, 35.09, 32.86));
const KIRYAT_ATA = locality('קרית אתא', square(35.09, 32.79, 35.13, 32.82));

describe('locality boundaries', () => {
  it('casts rays on concave rings', () => {
    const notch: Ring = [
      [0, 0],
      [4, 0],
      [4, 4],
      [2, 2],
      [0, 4],
      [0, 0],
    ];
    assert.equal(pointInRing(1, 1, notch), true);
    assert.equal(pointInRing(2, 3, notch), false);
    assert.equal(pointInRing(5, 1, notch), false);
  });

  it('finds a locality by exact name, an English alias, or one unambiguous partial name', () => {
    const all = [RAMAT_GAN, GIVATAYIM, KIRYAT_YAM, KIRYAT_ATA];
    assert.equal(findLocality(all, 'רמת-גן')?.name, 'רמת גן');
    assert.equal(findLocality(all, 'ramat gan')?.name, 'רמת גן');
    assert.equal(findLocality(all, 'קרית ים')?.name, 'קרית ים');
    assert.equal(findLocality(all, 'קרית'), null, 'two localities contain it');
    assert.equal(findLocality(all, 'חיפה'), null);
    assert.equal(findLocality(all, '  '), null);
  });

  it('keeps a point inside its own city and rejects the neighbour', () => {
    assert.equal(pointInLocality(RAMAT_GAN, 34.83, 32.09), true);
    assert.equal(pointInLocality(RAMAT_GAN, 34.79, 32.09), false);
    assert.equal(pointInLocality(KIRYAT_YAM, 35.11, 32.8), false);
  });

  it('rejects a malformed file and treats a missing one as absent', async () => {
    assert.throws(() => parseLocalityFile({ localities: [{ name: 'x', polygons: [] }] }), /no polygons/);
    assert.throws(() => parseLocalityFile({ localities: [{ name: 'x', polygons: [[[[0, 0]]]] }] }), /invalid ring/);
    assert.throws(() => parseLocalityFile([]), /localities is not an array/);
    const dir = await mkdtemp(join(tmpdir(), 'localities-'));
    assert.equal(await loadLocalities(join(dir, 'missing.json')), null);
    const path = join(dir, 'ok.json');
    await writeFile(path, JSON.stringify({ source: 't', generated_at: '', localities: [RAMAT_GAN] }));
    assert.equal((await loadLocalities(path))?.[0]?.name, 'רמת גן');
  });
});

describe('buildLocalityFile', () => {
  it('reads WGS84 municipal polygons, merges parts by name, and keeps aliases', () => {
    const geojson = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { MUN_HEB: 'עפולה', MUN_ENG: 'Afula' },
          geometry: { type: 'Polygon', coordinates: [square(35.27, 32.58, 35.32, 32.63).slice(0, 4)] },
        },
        {
          type: 'Feature',
          properties: { MUN_HEB: 'עפולה' },
          geometry: { type: 'MultiPolygon', coordinates: [[square(35.33, 32.6, 35.34, 32.61)]] },
        },
        { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [square(35, 32, 35.1, 32.1)] } },
        { type: 'Feature', properties: { MUN_HEB: 'נקודה' }, geometry: { type: 'Point', coordinates: [35, 32] } },
        {
          type: 'Feature',
          properties: { MUN_HEB: 'הפוך' },
          geometry: { type: 'Polygon', coordinates: [square(32, 35, 32.1, 35.1)] },
        },
      ],
    };
    const { file, skipped } = buildLocalityFile(geojson, { source: 'test', now: new Date('2026-11-05T00:00:00Z') });
    assert.equal(file.localities.length, 1);
    const afula = file.localities[0]!;
    assert.deepEqual(afula.names, ['עפולה', 'Afula']);
    assert.equal(afula.polygons.length, 2);
    assert.deepEqual(afula.bbox, [35.27, 32.58, 35.34, 32.63]);
    // The open ring was closed.
    const ring = afula.polygons[0]![0]!;
    assert.deepEqual(ring[0], ring[ring.length - 1]);
    assert.equal(pointInLocality(afula, 35.3, 32.6), true);
    assert.equal(pointInLocality(afula, 35.335, 32.605), true);
    assert.deepEqual(
      skipped.map((entry) => entry.reason),
      ['no name', 'no polygon (נקודה)', 'outside Israel, wrong CRS? (הפוך)'],
    );
    assert.equal(file.generated_at, '2026-11-05T00:00:00.000Z');
  });

  it('converts ITM (EPSG:2039) and rounds to about a metre', () => {
    const itm = {
      type: 'FeatureCollection',
      crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::2039' } },
      features: [
        {
          type: 'Feature',
          properties: { SHEM_YISHUV: 'אפק' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [212000, 755000],
                [213000, 755000],
                [213000, 756000],
                [212000, 756000],
                [212000, 755000],
              ],
            ],
          },
        },
      ],
    };
    const { file } = buildLocalityFile(itm, { source: 'test' });
    const afek = file.localities[0]!;
    assert.equal(afek.name, 'אפק');
    const [lng, lat] = afek.polygons[0]![0]![0]!;
    assert.ok(lng > 35.1 && lng < 35.2, `lng ${lng}`);
    assert.ok(lat > 32.8 && lat < 32.9, `lat ${lat}`);
    assert.equal(String(lng).split('.')[1]!.length <= 5, true);
  });
});
