import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { distanceMeters, mockMapListings, saleKindLabel, toPropertyFeatures } from "./listings.ts";
import { CLUSTER_RADIUS_PX, POINT_RADIUS_PX, clusterCirclePaint, pointCirclePaint, readMapColors } from "./paint.ts";

const now = new Date("2026-10-27T12:00:00.000Z");

describe("mock map listings", () => {
  const listings = mockMapListings(now);

  it("ships fifteen active Tel Aviv points with lat and lng", () => {
    assert.equal(listings.length, 15);
    const ids = new Set(listings.map((listing) => listing.id));
    assert.equal(ids.size, 15);
    for (const listing of listings) {
      assert.equal(listing.city, "תל אביב-יפו");
      assert.equal(listing.status, "active");
      assert.equal(listing.is_archived, false);
      assert.equal(typeof listing.lat, "number");
      assert.equal(typeof listing.lng, "number");
      assert.ok(listing.lat > 32.03 && listing.lat < 32.15);
      assert.ok(listing.lng > 34.74 && listing.lng < 34.85);
      assert.equal(typeof listing.days_left, "number");
      assert.ok(listing.address.length > 0);
      assert.ok(listing.normalized_address.length > 0);
      assert.ok(listing.dedup_key.length > 0);
      assert.ok(listing.area);
    }
  });

  it("tags both a tender and a regular sale", () => {
    assert.equal(saleKindLabel("tender"), "מכרז");
    assert.equal(saleKindLabel("regular"), "מכר רגיל");
    assert.ok(listings.some((listing) => listing.sale_kind === "tender"));
    assert.ok(listings.some((listing) => listing.sale_kind === "regular"));
    for (const listing of listings) {
      if (listing.sale_kind === "regular") assert.equal(listing.auction_at, null);
      if (listing.sale_kind === "tender") assert.ok(listing.auction_at);
    }
  });

  it("keeps neighborhood groups tight and separate", () => {
    const groups = [listings.slice(0, 4), listings.slice(4, 8), listings.slice(8, 12)];
    for (const group of groups) {
      for (const left of group) {
        for (const right of group) {
          assert.ok(distanceMeters(left, right) < 500);
        }
      }
    }
    const centroids = groups.map((group) => ({
      lat: group.reduce((sum, listing) => sum + listing.lat, 0) / group.length,
      lng: group.reduce((sum, listing) => sum + listing.lng, 0) / group.length,
    }));
    for (let i = 0; i < centroids.length; i += 1) {
      for (let j = i + 1; j < centroids.length; j += 1) {
        assert.ok(distanceMeters(centroids[i], centroids[j]) > 2_000);
      }
    }
  });

  it("builds GeoJSON points as lng, lat", () => {
    const collection = toPropertyFeatures(listings);
    assert.equal(collection.features.length, 15);
    assert.deepEqual(collection.features[0].geometry.coordinates, [listings[0].lng, listings[0].lat]);
    assert.equal(collection.features[0].properties.id, listings[0].id);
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
