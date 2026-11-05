import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { feedHref, filtersFromSearchParams, filtersFromUrlSearchParams, hasFeedFilters, mapHref, needsOptionSearch, queryFromSearchParam, resolveFeedView, selectionChipLabel, viewFromSearchParams } from "./filters.ts";
import { foundPropertiesLabel } from "./labels.ts";
import { applyActiveFilters, propertyMatchesQuery } from "./query.ts";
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

  it("writes both view values, and leaves the param off when view is omitted", () => {
    assert.equal(params(feedHref({ view: "cards" })).get("view"), "cards");
    assert.equal(params(feedHref({ view: "list", propertyType: "apartment" })).get("view"), "list");
    assert.equal(params(feedHref({ propertyType: "apartment" })).get("view"), null);
  });
});

describe("queryFromSearchParam", () => {
  it("trims an empty query and clips a long one", () => {
    assert.equal(queryFromSearchParam(null), "");
    assert.equal(queryFromSearchParam("   "), "");
    assert.equal(queryFromSearchParam("  הרצל  "), "  הרצל  ");
    assert.equal(queryFromSearchParam("א".repeat(90)).length, 80);
  });
});

describe("feed query", () => {
  it("reads q and keeps it beside the other filters", () => {
    const filters = filtersFromSearchParams({ q: " 6904/12 ", city: "תל אביב-יפו", type: "apartment" });
    assert.equal(filters.q, " 6904/12 ");
    assert.deepEqual(filters.cities, ["תל אביב-יפו"]);
    const href = feedHref({ ...filters, view: "list" });
    const query = params(href);
    assert.equal(query.get("q"), "6904/12");
    assert.equal(query.get("view"), "list");
    assert.deepEqual(query.getAll("city"), ["תל אביב-יפו"]);
  });

  it("omits a blank query", () => {
    assert.equal(feedHref({ q: "   ", view: "cards" }), "/?view=cards");
  });
});

describe("propertyMatchesQuery", () => {
  const row = {
    city: "תל אביב-יפו",
    address: "הרצל 12, פלורנטין, תל אביב-יפו",
    name: "דירת 3 חדרים בפלורנטין",
    gush: 6904,
    helka: 12,
    sub_helka: 2,
  };

  it("matches city, address, title, and parcel forms", () => {
    assert.equal(propertyMatchesQuery(row, ""), true);
    assert.equal(propertyMatchesQuery(row, "   "), true);
    assert.equal(propertyMatchesQuery(row, "פלורנטין"), true);
    assert.equal(propertyMatchesQuery(row, "הרצל 12"), true);
    assert.equal(propertyMatchesQuery(row, "דירת 3"), true);
    assert.equal(propertyMatchesQuery(row, "6904"), true);
    assert.equal(propertyMatchesQuery(row, "6904/12"), true);
    assert.equal(propertyMatchesQuery(row, "גוש 6904 חלקה 12"), true);
    assert.equal(propertyMatchesQuery(row, "חיפה"), false);
  });
});

describe("saved favorites param", () => {
  it("reads saved=1 and writes it back beside the other filters", () => {
    const filters = filtersFromSearchParams({ saved: "1", city: "עכו", type: "house" });
    assert.equal(filters.saved, true);
    assert.equal(filtersFromSearchParams({}).saved, false);
    assert.equal(filtersFromSearchParams({ saved: "0" }).saved, false);
    const href = feedHref({ ...filters, view: "cards" });
    const query = params(href);
    assert.equal(query.get("saved"), "1");
    assert.deepEqual(query.getAll("city"), ["עכו"]);
    assert.deepEqual(query.getAll("type"), ["house"]);
  });

  it("keeps repeated city params when they come from a URLSearchParams", () => {
    const search = new URLSearchParams();
    search.append("city", "חיפה");
    search.append("city", "עכו");
    search.append("type", "apartment");
    search.set("saved", "1");
    const filters = filtersFromUrlSearchParams(search);
    assert.deepEqual(filters.cities, ["חיפה", "עכו"]);
    assert.deepEqual(filters.propertyTypes, ["apartment"]);
    assert.equal(filters.saved, true);
  });
});

describe("selectionChipLabel", () => {
  it("names one choice and counts several", () => {
    assert.equal(selectionChipLabel("עיר", []), "עיר");
    assert.equal(selectionChipLabel("עיר", ["ירושלים"]), "עיר: ירושלים");
    assert.equal(selectionChipLabel("עיר", ["ירושלים", "חיפה"]), "2 נבחרו");
  });
});

describe("foundPropertiesLabel", () => {
  it("uses singular for one property", () => {
    assert.equal(foundPropertiesLabel(0), "נמצאו 0 נכסים");
    assert.equal(foundPropertiesLabel(1), "נמצא נכס אחד");
    assert.equal(foundPropertiesLabel(4), "נמצאו 4 נכסים");
  });
});

describe("mapHref", () => {
  it("opens the map with no query when the feed has none", () => {
    assert.equal(mapHref(""), "/map");
    assert.equal(mapHref("?"), "/map");
  });

  it("keeps the current feed filters on the map url", () => {
    const href = mapHref("city=חיפה&city=עכו&type=apartment&q=הרצל&saved=1&view=list&area=11111111-1111-4111-8111-111111111111");
    const query = params(href);
    assert.equal(href.startsWith("/map?"), true);
    assert.deepEqual(query.getAll("city"), ["חיפה", "עכו"]);
    assert.equal(query.get("type"), "apartment");
    assert.equal(query.get("q"), "הרצל");
    assert.equal(query.get("saved"), "1");
    assert.equal(query.get("view"), "list");
    assert.equal(query.get("area"), "11111111-1111-4111-8111-111111111111");
  });
});

describe("hasFeedFilters", () => {
  it("is false until a chip, query, area, or favorites filter is set", () => {
    assert.equal(hasFeedFilters({ areaId: null, cities: [], propertyTypes: [] }), false);
    assert.equal(hasFeedFilters({ areaId: null, cities: ["עכו"], propertyTypes: [], saved: false }), true);
    assert.equal(hasFeedFilters({ areaId: null, cities: [], propertyTypes: [], saved: true }), true);
    assert.equal(hasFeedFilters({ areaId: null, cities: [], propertyTypes: [], q: "   " }), false);
  });
});

describe("viewFromSearchParams", () => {
  it("defaults to cards unless the param is list", () => {
    assert.equal(viewFromSearchParams({}), "cards");
    assert.equal(viewFromSearchParams({ view: "cards" }), "cards");
    assert.equal(viewFromSearchParams({ view: "list" }), "list");
    assert.equal(viewFromSearchParams({ view: ["list", "cards"] }), "list");
    assert.equal(viewFromSearchParams({ view: "grid" }), "cards");
  });
});

describe("resolveFeedView", () => {
  it("lets an explicit query value win over storage", () => {
    assert.equal(resolveFeedView("cards", "list"), "cards");
    assert.equal(resolveFeedView("list", "cards"), "list");
    assert.equal(resolveFeedView("nope", "list"), "cards");
  });

  it("uses a stored cards or list choice only when the query param is missing", () => {
    assert.equal(resolveFeedView(null, "list"), "list");
    assert.equal(resolveFeedView(undefined, "cards"), "cards");
    assert.equal(resolveFeedView("", "list"), "list");
    assert.equal(resolveFeedView(null, "grid"), "cards");
    assert.equal(resolveFeedView(null, null), "cards");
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

  it("combines a text query with the city filter and still hides inactive rows", () => {
    const matched = applyActiveFilters(
      [
        { ...listing("תל אביב-יפו", "apartment"), address: "הרצל 12", name: "דירה", gush: 6904, helka: 12 },
        { ...listing("חיפה", "apartment"), address: "הרצל 1", name: "דירה", gush: 1, helka: 1 },
        { ...listing("תל אביב-יפו", "apartment", "closed"), address: "הרצל 12", name: "דירה", gush: 6904, helka: 12 },
      ],
      { areaId: null, propertyTypes: [], cities: ["תל אביב-יפו"], q: "6904/12" },
      [],
    );
    assert.deepEqual(matched.map((property) => property.id), ["תל אביב-יפו-apartment"]);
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

describe("needsOptionSearch", () => {
  it("adds a search box only to long dropdowns", () => {
    assert.equal(needsOptionSearch(2), false);
    assert.equal(needsOptionSearch(8), false);
    assert.equal(needsOptionSearch(9), true);
    assert.equal(needsOptionSearch(40), true);
  });
});
