import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  HEBREW_TEXT_FIELD,
  applyHebrewPlaceNames,
  fontStackWithHebrew,
  placeNameLayerIds,
} from "./hebrew-labels.ts";

describe("Hebrew map labels", () => {
  it("prefers name_he and falls back to name", () => {
    assert.deepEqual(HEBREW_TEXT_FIELD, ["coalesce", ["get", "name_he"], ["get", "name"]]);
  });

  it("selects place-name symbol layers and skips shields and our count", () => {
    const ids = placeNameLayerIds(
      [
        { id: "road-label", type: "symbol", layout: { "text-field": ["get", "name"] } },
        { id: "settlement-label", type: "symbol", layout: { "text-field": ["coalesce", ["get", "name_en"], ["get", "name"]] } },
        { id: "road-number-shield", type: "symbol", layout: { "text-field": ["get", "ref"] } },
        { id: "property-cluster-count", type: "symbol", layout: { "text-field": ["get", "point_count_abbreviated"] } },
        { id: "water", type: "fill", layout: { "text-field": ["get", "name"] } },
        { id: "poi", type: "symbol", layout: {} },
      ],
      ["property-cluster-count"],
    );
    assert.deepEqual(ids, ["road-label", "settlement-label"]);
  });

  it("appends a Hebrew font without touching expressions", () => {
    assert.deepEqual(fontStackWithHebrew(["DIN Pro Medium"]), ["DIN Pro Medium", "Arial Unicode MS Regular"]);
    assert.equal(fontStackWithHebrew(["DIN Pro Medium", "Arial Unicode MS Regular"]), null);
    assert.equal(fontStackWithHebrew(["step", ["zoom"], ["DIN Pro Medium"], 12, ["DIN Pro Bold"]]), null);
    assert.deepEqual(fontStackWithHebrew(undefined), ["Arial Unicode MS Regular"]);
  });

  it("writes the Hebrew field onto matching layers", () => {
    const updates: Array<[string, string, unknown]> = [];
    applyHebrewPlaceNames({
      getStyle: () => ({
        layers: [
          {
            id: "place",
            type: "symbol",
            layout: { "text-field": ["get", "name_en"], "text-font": ["DIN Pro Medium"] },
          },
          { id: "shield", type: "symbol", layout: { "text-field": ["get", "ref"], "text-font": ["DIN Pro Medium"] } },
        ],
      }),
      setLayoutProperty(layerId, name, value) {
        updates.push([layerId, name, value]);
      },
    });
    assert.deepEqual(updates, [
      ["place", "text-field", ["coalesce", ["get", "name_he"], ["get", "name"]]],
      ["place", "text-font", ["DIN Pro Medium", "Arial Unicode MS Regular"]],
    ]);
  });
});
