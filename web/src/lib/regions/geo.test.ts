import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  MUNICIPALITY_GEOJSON_URL,
  REGION_GEOJSON_URL,
  filterListingsByRegion,
  geometryContains,
  isRegionId,
  municipalitiesForRegion,
  parseMunicipalityCollection,
  parseRegionCollection,
  regionColumns,
  regionIdAt,
  regionLabelCollection,
} from "./geo.ts";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function square(
  id: string,
  name: string,
  sort: number,
  west: number,
  south: number,
  east: number,
  north: number,
) {
  return {
    type: "Feature",
    properties: {
      id,
      name_he: name,
      sort_order: sort,
      label_lat: (south + north) / 2,
      label_lng: (west + east) / 2,
    },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
          [west, south],
        ],
      ],
    },
  };
}

describe("region columns", () => {
  it("treats a missing migration column as null", () => {
    assert.deepEqual(regionColumns({}), { region_id: null, municipality_id: null });
    assert.deepEqual(regionColumns({ region_id: null, municipality_id: null }), {
      region_id: null,
      municipality_id: null,
    });
    assert.deepEqual(regionColumns({ region_id: " tel_aviv ", municipality_id: "abc" }), {
      region_id: "tel_aviv",
      municipality_id: "abc",
    });
  });
});

describe("region geometry", () => {
  const collection = parseRegionCollection({
    type: "FeatureCollection",
    features: [
      square("outer", "חיצוני", 2, 0, 0, 10, 10),
      square("inner", "פנימי", 1, 4, 4, 6, 6),
      {
        type: "Feature",
        properties: { id: "ring", name_he: "טבעת", sort_order: 3, label_lat: null, label_lng: null },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [0, 0],
              [10, 0],
              [10, 10],
              [0, 10],
              [0, 0],
            ],
            [
              [4, 4],
              [6, 4],
              [6, 6],
              [4, 6],
              [4, 4],
            ],
          ],
        },
      },
    ],
  });

  it("prefers the smaller region when polygons overlap and skips a hole", () => {
    assert.equal(regionIdAt(collection, 5, 5), "inner");
    assert.equal(regionIdAt(collection, 1, 1), "outer");
    assert.equal(regionIdAt(collection, 20, 20), null);
    const ring = collection.features.find((feature) => feature.properties.id === "ring");
    assert.ok(ring);
    assert.equal(geometryContains(ring.geometry, 1, 1), true);
    assert.equal(geometryContains(ring.geometry, 5, 5), false);
  });

  it("trusts region_id and falls back to the point when the column is missing", () => {
    const listings = [
      { id: "stored", lat: 5, lng: 5, region_id: "outer" },
      { id: "placed", lat: 5, lng: 5, region_id: null },
      { id: "untagged", lat: 1, lng: 1 },
    ];
    assert.deepEqual(
      filterListingsByRegion(listings, "outer", collection).map((listing) => listing.id),
      ["stored", "untagged"],
    );
    assert.deepEqual(
      filterListingsByRegion(listings, "inner", collection).map((listing) => listing.id),
      ["placed"],
    );
  });

  it("omits a label that has no anchor", () => {
    const labels = regionLabelCollection(collection);
    assert.deepEqual(
      labels.features.map((feature) => feature.properties.id),
      ["inner", "outer"],
    );
    assert.deepEqual(labels.features[0]?.geometry.coordinates, [5, 5]);
  });

  it("rejects a query id that is not a region slug", () => {
    assert.equal(isRegionId("tel_aviv"), true);
    assert.equal(isRegionId("Tel Aviv"), false);
    assert.equal(isRegionId(""), false);
  });
});

describe("published region files", () => {
  const regions = parseRegionCollection(
    JSON.parse(readFileSync(join(webRoot, "public/geo/regions.geojson"), "utf8")),
  );
  const municipalities = parseMunicipalityCollection(
    JSON.parse(readFileSync(join(webRoot, "public/geo/municipalities.geojson"), "utf8")),
  );

  it("loads 13 regions and 233 municipalities", () => {
    assert.equal(regions.features.length, 13);
    assert.equal(municipalities.features.length, 233);
    const regionIds = new Set(regions.features.map((feature) => feature.properties.id));
    for (const feature of municipalities.features) {
      assert.equal(regionIds.has(feature.properties.region_id), true);
      assert.ok(feature.properties.name_he.length > 0);
    }
  });

  it("places each region's label anchor inside that region", () => {
    for (const feature of regions.features) {
      const { id, label_lng, label_lat, name_he } = feature.properties;
      assert.ok(name_he.length > 0, id);
      assert.ok(label_lng !== null && label_lat !== null, id);
      assert.equal(regionIdAt(regions, label_lng, label_lat), id, id);
    }
  });

  it("places Florentin in Tel Aviv and leaves the sea unassigned", () => {
    assert.equal(regionIdAt(regions, 34.7703, 32.0566), "tel_aviv");
    assert.equal(regionIdAt(regions, 34.2, 32.5), null);
  });

  it("keeps municipalities inside their region", () => {
    const telAviv = municipalitiesForRegion(municipalities, "tel_aviv");
    assert.equal(telAviv.features.length, 1);
    assert.equal(telAviv.features[0]?.properties.name_he.length > 0, true);
    const golan = municipalitiesForRegion(municipalities, "golan_upper_galilee");
    assert.ok(golan.features.length > 1);
    assert.ok(
      golan.features.every(
        (feature, index) =>
          index === 0 ||
          feature.properties.name_he.localeCompare(golan.features[index - 1]?.properties.name_he ?? "", "he") >= 0,
      ),
    );
  });
});

describe("lazy geometry", () => {
  it("fetches the geojson files instead of importing them", () => {
    assert.equal(REGION_GEOJSON_URL, "/geo/regions.geojson");
    assert.equal(MUNICIPALITY_GEOJSON_URL, "/geo/municipalities.geojson");
    const sourceRoot = join(webRoot, "src");
    for (const file of walk(sourceRoot)) {
      if (file.endsWith(".test.ts") || file.endsWith(`${join("regions", "geo.ts")}`)) continue;
      const text = readFileSync(file, "utf8");
      assert.equal(text.includes("regions.geojson"), false, file);
      assert.equal(text.includes("municipalities.geojson"), false, file);
    }
  });
});

function walk(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walk(path));
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) found.push(path);
  }
  return found;
}
