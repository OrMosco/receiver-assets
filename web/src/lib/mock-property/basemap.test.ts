import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LIGHT_STYLE, SATELLITE_STYLE } from "../map/paint.ts";
import {
  MOCK_PROPERTY_LAYERS,
  defaultMockMapLayer,
  mapStyleForLayer,
  mockMapNeedsToken,
  type MockMapLayer,
} from "./basemap.ts";

describe("mock map layers", () => {
  it("opens on satellite and offers the regular map", () => {
    assert.equal(defaultMockMapLayer().id, "satellite");
    assert.equal(defaultMockMapLayer().labelHe, "לווין");
    assert.deepEqual(
      MOCK_PROPERTY_LAYERS.map((layer) => layer.labelHe),
      ["לווין", "מפה"],
    );
    assert.equal(mapStyleForLayer(MOCK_PROPERTY_LAYERS[0]), SATELLITE_STYLE);
    assert.equal(mapStyleForLayer(MOCK_PROPERTY_LAYERS[1]), LIGHT_STYLE);
    assert.equal(mockMapNeedsToken(MOCK_PROPERTY_LAYERS), true);
  });

  it("builds a raster style without adding that layer to the mock", () => {
    const ortho: MockMapLayer = {
      id: "ortho-2015",
      labelHe: "אורתופוטו 2015",
      kind: "raster",
      tiles: ["https://example.test/tiles/{z}/{y}/{x}"],
      attribution: "Survey of Israel",
      requiresToken: false,
    };
    const style = mapStyleForLayer(ortho);
    assert.notEqual(typeof style, "string");
    if (typeof style === "string") return;
    const source = style.sources?.["mock-raster-ortho-2015"];
    assert.equal(source?.type, "raster");
    assert.equal(style.layers?.[0]?.id, "mock-raster-ortho-2015");
    assert.equal(style.layers?.[0]?.type, "raster");
    assert.equal(mockMapNeedsToken([ortho, ...MOCK_PROPERTY_LAYERS]), false);
    assert.equal(
      MOCK_PROPERTY_LAYERS.some((layer) => layer.kind === "raster"),
      false,
    );
  });
});
