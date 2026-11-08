import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseAppraisalFacts } from "./appraisal.ts";
import {
  NO_DATA,
  documentChips,
  headlineStats,
  marketTiles,
  parcelLine,
  publishedLabel,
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

  it("falls back to the listing row, then to the dash", () => {
    const stats = headlineStats({ property_type: "apartment", size_sqm: 78, name: "דירת 3.5 חדרים", rooms: null }, null);
    assert.deepEqual(
      stats.map((stat) => stat.value),
      ["דירה", "78", "3.5", NO_DATA],
    );
    assert.equal(stats[1].label, "מ״ר");
    const empty = headlineStats({ property_type: "plot", size_sqm: null, name: null }, null);
    assert.deepEqual(
      empty.map((stat) => stat.value),
      ["מגרש", NO_DATA, NO_DATA, NO_DATA],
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

  it("shows the dash for market data that is not connected yet", () => {
    const tiles = marketTiles({ avg_price_per_sqm: null });
    assert.deepEqual(
      tiles.map((tile) => tile.value),
      [NO_DATA, NO_DATA, NO_DATA, NO_DATA],
    );
    assert.notEqual(marketTiles({ avg_price_per_sqm: 19800 })[2].value, NO_DATA);
  });

  it("says when the listing was published", () => {
    const now = Date.parse("2026-11-08T12:00:00Z");
    assert.equal(publishedLabel("2026-11-06T12:00:00Z", now), "פורסם לפני 2 ימים");
  });
});
