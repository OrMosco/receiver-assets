import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PropertyListItem } from "@/lib/data/repository";
import { locatedProperties, locatedPoint, toPropertyFeatures } from "./listings.ts";
import { CLUSTER_RADIUS_PX, POINT_RADIUS_PX, clusterCirclePaint, pointCirclePaint, readMapColors } from "./paint.ts";

function item(overrides: Partial<PropertyListItem> & { id: string }): PropertyListItem {
  return {
    id: overrides.id,
    lawyer_email: null,
    lawyer_phone: null,
    law_firm: "משרד",
    address: "הרצל 1",
    city: "חיפה",
    property_type: "apartment",
    name: null,
    normalized_address: "הרצל 1",
    area_id: null,
    area: null,
    size_sqm: null,
    gush: null,
    helka: null,
    sub_helka: null,
    rooms: null,
    lat: null,
    lng: null,
    min_price: null,
    auction_at: null,
    market_comparison: null,
    avg_price_per_sqm: null,
    recommended_bid: null,
    receiver_id: null,
    document_url: null,
    image_url: null,
    image_source: null,
    image_is_illustrative: false,
    image_captured_at: null,
    status: "active",
    scanned_at: "2026-01-01T00:00:00.000Z",
    expires_at: "2026-02-01T00:00:00.000Z",
    is_archived: false,
    archived_at: null,
    dedup_key: "k",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    days_left: 10,
    days_to_auction: null,
    ...overrides,
  };
}

describe("located properties", () => {
  it("keeps a finite coordinate pair and drops a property with no point", () => {
    const placed = item({ id: "placed", lat: 32.08, lng: 34.78, city: "תל אביב-יפו" });
    const missing = item({ id: "missing", city: "פתח תקווה" });
    const half = item({ id: "half", lat: 31.9, lng: null });
    const listings = locatedProperties([placed, missing, half]);
    assert.equal(listings.length, 1);
    assert.equal(listings[0]?.id, "placed");
    assert.equal(listings[0]?.lat, 32.08);
    assert.equal(listings[0]?.lng, 34.78);
    assert.equal(locatedPoint(missing), null);
    assert.equal(locatedPoint(half), null);
  });

  it("rejects a coordinate outside the WGS84 range", () => {
    assert.equal(locatedPoint(item({ id: "lat", lat: 91, lng: 34.7 })), null);
    assert.equal(locatedPoint(item({ id: "lng", lat: 32, lng: 181 })), null);
    assert.equal(locatedPoint(item({ id: "nan", lat: Number.NaN, lng: 34.7 })), null);
  });

  it("builds one GeoJSON point per property, as lng then lat", () => {
    const listings = locatedProperties([
      item({ id: "a", lat: 32.08, lng: 34.78 }),
      item({ id: "b", lat: 31.25, lng: 34.79 }),
    ]);
    const collection = toPropertyFeatures(listings);
    assert.equal(collection.type, "FeatureCollection");
    assert.equal(collection.features.length, 2);
    assert.equal(collection.features[0]?.geometry.type, "Point");
    assert.deepEqual(collection.features[0]?.geometry.coordinates, [34.78, 32.08]);
    assert.equal(collection.features[0]?.properties.id, "a");
    assert.equal(collection.features[0]?.geometry.coordinates.length, 2);
  });
});

describe("map paint", () => {
  it("keeps dots and clusters a fixed pixel size", () => {
    const colors = readMapColors({
      getPropertyValue(name: string) {
        if (name === "--color-primary") return " teal ";
        if (name === "--color-surface") return "white";
        if (name === "--color-primary-foreground") return "ink";
        return "";
      },
    });
    assert.equal(colors.primary, "teal");
    const point = pointCirclePaint(colors, null);
    const cluster = clusterCirclePaint(colors);
    assert.equal(point["circle-radius"], POINT_RADIUS_PX);
    assert.equal(typeof point["circle-radius"], "number");
    assert.equal(cluster["circle-radius"], 20);
    assert.equal(typeof cluster["circle-radius"], "number");
    assert.ok(CLUSTER_RADIUS_PX > 0);
    assert.throws(() => readMapColors({ getPropertyValue: () => "  " }));
  });
});
