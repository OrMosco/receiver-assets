import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HEBREW_FONT } from "../map/hebrew-labels.ts";
import {
  REGION_FILL_HOVER,
  REGION_FILL_REST,
  REGION_FILL_SELECTED,
  regionFillPaint,
  regionLabelLayout,
  regionLabelPaint,
  readRegionColors,
} from "./paint.ts";

const colors = readRegionColors({
  getPropertyValue(name: string) {
    if (name === "--color-primary") return " #3530d2 ";
    if (name === "--color-surface") return " white ";
    if (name === "--color-title") return " navy ";
    return "";
  },
});

describe("region paint", () => {
  it("reads brand colors from the theme tokens", () => {
    assert.deepEqual(colors, { primary: "#3530d2", surface: "white", title: "navy" });
  });

  it("keeps a faint fill and strengthens the hovered or selected region", () => {
    assert.equal(regionFillPaint(colors, null, [])["fill-color"], "#3530d2");
    assert.equal(regionFillPaint(colors, null, [])["fill-opacity"], REGION_FILL_REST);
    assert.deepEqual(regionFillPaint(colors, "haifa", ["tel_aviv"])["fill-opacity"], [
      "case",
      ["==", ["get", "id"], "haifa"],
      REGION_FILL_HOVER,
      ["match", ["get", "id"], ["tel_aviv"], REGION_FILL_SELECTED, REGION_FILL_REST],
    ]);
  });

  it("labels regions in Hebrew with the map font", () => {
    const layout = regionLabelLayout();
    assert.deepEqual(layout?.["text-field"], ["get", "name_he"]);
    assert.deepEqual(layout?.["text-font"], [HEBREW_FONT]);
    assert.equal(regionLabelPaint(colors)["text-color"], "navy");
    assert.equal(regionLabelPaint(colors)["text-halo-color"], "white");
  });
});
