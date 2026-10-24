import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { feedHref, filtersFromSearchParams } from "./filters.ts";
import { applyActiveFilters } from "./query.ts";
import type { Property, PropertyType } from "./types.ts";

function params(href: string): URLSearchParams {
  return new URL(href, "http://localhost").searchParams;
}

function listing(city: string, propertyType: PropertyType, status: Property["status"] = "active", archived = false): Property {
  return {
    id: `${city}-${propertyType}`,
    city,
    property_type: propertyType,
    status,
    is_archived: archived,
    area_id: null,
  } as Property;
}

describe("filtersFromSearchParams", () => {
  it("keeps every repeated type and city, and drops blanks and duplicates", () => {
    const filters = filtersFromSearchParams({
      type: ["apartment", "nope", "house", "apartment"],
      city: ["  תל אביב  ", "", "תל אביב", "חיפה"],
    });
    assert.deepEqual(filters.propertyTypes, ["apartment", "house"]);
    assert.deepEqual(filters.cities, ["תל אביב", "חיפה"]);
  });

  it("reads a single string the same way as a one-item list", () => {
    const filters = filtersFromSearchParams({ type: "plot", city: "עכו" });
    assert.deepEqual(filters.propertyTypes, ["plot"]);
    assert.deepEqual(filters.cities, ["עכו"]);
  });
});

describe("feedHref", () => {
  it("repeats type and city query params", () => {
    const href = feedHref({
      propertyTypes: ["apartment", "house"],
      cities: ["חיפה", "עכו"],
      view: "list",
    });
    const query = params(href);
    assert.deepEqual(query.getAll("type"), ["apartment", "house"]);
    assert.deepEqual(query.getAll("city"), ["חיפה", "עכו"]);
    assert.equal(query.get("view"), "list");
  });

  it("wraps a legacy singular city and type", () => {
    const query = params(feedHref({ propertyType: "plot", city: "עכו" }));
    assert.deepEqual(query.getAll("type"), ["plot"]);
    assert.deepEqual(query.getAll("city"), ["עכו"]);
  });

  it("omits empty selections", () => {
    assert.equal(feedHref({ propertyTypes: [], cities: [] }), "/");
  });
});

describe("applyActiveFilters", () => {
  const rows = [
    listing("חיפה", "apartment"),
    listing("עכו", "house"),
    listing("ירושלים", "apartment"),
    listing("חיפה", "plot", "closed"),
    listing("חיפה", "commercial", "active", true),
  ];

  it("matches any selected type and any selected city", () => {
    const matched = applyActiveFilters(
      rows,
      { areaId: null, propertyTypes: ["apartment", "house"], cities: ["חיפה", "עכו"] },
      [],
    ).map((property) => property.id);
    assert.deepEqual(matched, ["חיפה-apartment", "עכו-house"]);
  });

  it("treats an empty list as every value, and still hides inactive rows", () => {
    const matched = applyActiveFilters(rows, { areaId: null, propertyTypes: [], cities: [] }, []).map(
      (property) => property.id,
    );
    assert.deepEqual(matched, ["חיפה-apartment", "עכו-house", "ירושלים-apartment"]);
  });

  it("trims the property city before comparing", () => {
    const matched = applyActiveFilters(
      [listing("  עכו  ", "house")],
      { areaId: null, propertyTypes: [], cities: ["עכו"] },
      [],
    );
    assert.equal(matched.length, 1);
  });
});
