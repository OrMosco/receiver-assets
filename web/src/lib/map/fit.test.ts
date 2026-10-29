import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAP_FIT_MARGIN_DESKTOP_PX,
  MAP_FIT_MARGIN_MOBILE_PX,
  MAP_FIT_MAX_ZOOM,
  MAP_SHEET_BAND_PX,
  MAP_TOGGLE_BOTTOM_PX,
  fitPadding,
  pointBounds,
} from "./fit.ts";

describe("pointBounds", () => {
  it("returns null without points", () => {
    assert.equal(pointBounds([]), null);
  });

  it("collapses to the point itself when there is one", () => {
    assert.deepEqual(pointBounds([{ lng: 34.78, lat: 32.08 }]), [
      [34.78, 32.08],
      [34.78, 32.08],
    ]);
  });

  it("spans west/south to east/north", () => {
    assert.deepEqual(
      pointBounds([
        { lng: 35.0, lat: 32.8 },
        { lng: 34.8, lat: 31.2 },
        { lng: 35.5, lat: 33.0 },
      ]),
      [
        [34.8, 31.2],
        [35.5, 33.0],
      ],
    );
  });

  it("skips non-finite coordinates", () => {
    assert.deepEqual(pointBounds([{ lng: Number.NaN, lat: 1 }, { lng: 2, lat: 3 }]), [
      [2, 3],
      [2, 3],
    ]);
    assert.equal(pointBounds([{ lng: Number.NaN, lat: 1 }]), null);
  });
});

describe("fitPadding", () => {
  it("clears the style toggle on top and the sheet band at the bottom on a phone", () => {
    assert.deepEqual(fitPadding({ width: 390, height: 780 }), {
      top: MAP_TOGGLE_BOTTOM_PX + MAP_FIT_MARGIN_MOBILE_PX,
      bottom: MAP_SHEET_BAND_PX + MAP_FIT_MARGIN_MOBILE_PX,
      left: MAP_FIT_MARGIN_MOBILE_PX,
      right: MAP_FIT_MARGIN_MOBILE_PX,
    });
  });

  it("uses the wider margin from md", () => {
    const padding = fitPadding({ width: 1280, height: 736 });
    assert.equal(padding.left, MAP_FIT_MARGIN_DESKTOP_PX);
    assert.equal(padding.top, MAP_TOGGLE_BOTTOM_PX + MAP_FIT_MARGIN_DESKTOP_PX);
    assert.equal(padding.bottom, MAP_SHEET_BAND_PX + MAP_FIT_MARGIN_DESKTOP_PX);
  });

  it("adds a header overlap on top and an open sheet at the bottom", () => {
    const padding = fitPadding({ width: 390, height: 900, headerOverlap: 64, sheetOverlap: 300 });
    assert.equal(padding.top, 64 + MAP_TOGGLE_BOTTOM_PX + MAP_FIT_MARGIN_MOBILE_PX);
    assert.equal(padding.bottom, 300 + MAP_FIT_MARGIN_MOBILE_PX);
  });

  it("never leaves less than 40% of a short frame for the points", () => {
    const padding = fitPadding({ width: 200, height: 200, sheetOverlap: 400 });
    assert.ok(padding.top + padding.bottom <= 120);
    assert.ok(padding.left + padding.right <= 120);
  });

  it("keeps a single point at neighbourhood zoom", () => {
    assert.equal(MAP_FIT_MAX_ZOOM, 14);
  });
});
