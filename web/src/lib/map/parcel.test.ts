import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { multiPolygonBounds, multiPolygonCenter } from "./parcel.ts";

describe("multiPolygonBounds", () => {
  it("frames every ring", () => {
    const bounds = multiPolygonBounds({
      type: "MultiPolygon",
      coordinates: [
        [
          [
            [34.7, 32.0],
            [34.8, 32.0],
            [34.75, 32.1],
            [34.7, 32.0],
          ],
        ],
      ],
    });
    assert.deepEqual(bounds, [
      [34.7, 32.0],
      [34.8, 32.1],
    ]);
  });

  it("returns null for an empty geometry", () => {
    assert.equal(multiPolygonBounds({ type: "MultiPolygon", coordinates: [] }), null);
    assert.equal(multiPolygonCenter({ type: "MultiPolygon", coordinates: [] }), null);
  });

  it("centers the bounding box", () => {
    const center = multiPolygonCenter({
      type: "MultiPolygon",
      coordinates: [
        [
          [
            [34, 32],
            [36, 32],
            [36, 34],
            [34, 34],
            [34, 32],
          ],
        ],
      ],
    });
    assert.deepEqual(center, { lng: 35, lat: 33 });
  });
});
