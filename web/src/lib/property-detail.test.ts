import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseAppraisalFacts } from "./appraisal.ts";
import {
  documentChips,
  headlineStats,
  marketTiles,
  parcelLine,
  publishedLabel,
  similarListings,
} from "./property-detail.ts";

const facts = parseAppraisalFacts({
  property_id: "p1",
  floor: 1,
  building_floors: 5,
  rooms: "4.0",
  registered_area_sqm: "98.40",
  gross_area_sqm: "105.00",
});

describe("headlineStats", () => {
  it("prefers appraisal values and shows registered and gross area", () => {
    const stats = headlineStats({ property_type: "apartment", size_sqm: 78, name: null, rooms: null }, facts);
    assert.deepEqual(
      stats.map((stat) => [stat.value, stat.suffix, stat.label]),
      [
        ["דירה", null, "סוג נכס"],
        ["98.4", null, "מ״ר רשום · 105 ברוטו"],
        ["4", null, "חדרים"],
        ["1", " / 5", "קומה"],
      ],
    );
  });

  it("falls back to the listing row and leaves out what is unknown", () => {
    const stats = headlineStats({ property_type: "apartment", size_sqm: 78, name: "דירת 3.5 חדרים", rooms: null }, null);
    assert.deepEqual(
      stats.map((stat) => [stat.value, stat.label]),
      [
        ["דירה", "סוג נכס"],
        ["78", "מ״ר"],
        ["3.5", "חדרים"],
      ],
    );
    const empty = headlineStats({ property_type: "plot", size_sqm: null, name: null }, null);
    assert.deepEqual(
      empty.map((stat) => stat.value),
      ["מגרש"],
    );
  });
});

describe("page helpers", () => {
  it("builds the parcel line only with both גוש and חלקה", () => {
    assert.equal(parcelLine(6712, 254, 4), "גוש 6712 חלקה 254 תת-חלקה 4");
    assert.equal(parcelLine(6712, 254, null), "גוש 6712 חלקה 254");
    assert.equal(parcelLine(6712, null, 4), null);
  });

  it("labels document chips by type and links them to the download route", () => {
    const chips = documentChips(
      [
        { id: "d1", doc_type: "appraisal", file_name: "shuma.pdf" },
        { id: "d2", doc_type: "registry_extract", file_name: "nesach.pdf" },
        { id: "d3", doc_type: "appraisal", file_name: "shuma2.pdf" },
      ],
      "https://example.test/tender.pdf",
    );
    assert.deepEqual(
      chips.map((chip) => [chip.label, chip.href, chip.external]),
      [
        ["מסמך המכרז", "https://example.test/tender.pdf", true],
        ["שומת שמאי", "/api/property-documents/d1?download=1", false],
        ["נסח טאבו", "/api/property-documents/d2?download=1", false],
        ["שומת שמאי 2", "/api/property-documents/d3?download=1", false],
      ],
    );
    assert.deepEqual(documentChips([], null), []);
  });

  it("returns only the market cards that have a value", () => {
    assert.deepEqual(marketTiles({ avg_price_per_sqm: null }), []);
    assert.deepEqual(
      marketTiles({ avg_price_per_sqm: 19800 }).map((tile) => tile.label),
      ["ממוצע למ״ר באזור"],
    );
  });

  it("says when the listing was published", () => {
    const now = Date.parse("2026-11-08T12:00:00Z");
    assert.equal(publishedLabel("2026-11-06T12:00:00Z", now), "פורסם לפני 2 ימים");
  });

  it("picks similar listings: same city and type first, nearest auction first", () => {
    const current = { id: "x", city: "חיפה", property_type: "apartment" as const, auction_at: null };
    const all = [
      current,
      { id: "a", city: "חיפה", property_type: "commercial" as const, auction_at: "2026-11-20T10:00:00Z" },
      { id: "b", city: "חיפה", property_type: "apartment" as const, auction_at: "2026-12-01T10:00:00Z" },
      { id: "c", city: "חיפה", property_type: "apartment" as const, auction_at: "2026-11-15T10:00:00Z" },
      { id: "d", city: "תל אביב-יפו", property_type: "apartment" as const, auction_at: null },
      { id: "e", city: "אילת", property_type: "plot" as const, auction_at: "2026-11-10T10:00:00Z" },
    ];
    assert.deepEqual(similarListings(all, current).map((item) => item.id), ["c", "b", "a"]);
    assert.deepEqual(similarListings(all, current, 5).map((item) => item.id), ["c", "b", "a", "d"]);
    assert.deepEqual(similarListings([current], current), []);
  });
});
