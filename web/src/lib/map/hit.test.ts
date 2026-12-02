import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { MUNICIPALITY_FILL_LAYER_ID, REGION_FILL_LAYER_ID } from "../regions/paint.ts";
import { CLUSTER_LAYER_ID, POINT_LAYER_ID } from "./paint.ts";
import {
  MARKER_HIT_BOX_PX,
  markerHitBounds,
  orderClickFeatures,
  propertyMapInteractiveLayers,
  regionPickerInteractiveLayers,
  resolveMapClick,
  type ClickFeature,
} from "./hit.ts";

function feature(layerId: string, properties: Record<string, unknown>, coordinates: unknown[] = [34.7, 32.0]): ClickFeature {
  return { layerId, properties, geometryType: "Point", coordinates };
}

describe("map click order", () => {
  it("lets an exact marker win over a region listed first", () => {
    const exact = [
      feature(REGION_FILL_LAYER_ID, { id: "tel_aviv" }),
      feature(POINT_LAYER_ID, { id: "property-1" }),
    ];
    const target = resolveMapClick(orderClickFeatures(exact, []));
    assert.deepEqual(target, { kind: "property", id: "property-1" });
  });

  it("lets a near-miss marker from the padded query win over the region fill", () => {
    const exact = [feature(REGION_FILL_LAYER_ID, { id: "haifa" })];
    const padded = [feature(POINT_LAYER_ID, { id: "property-2" })];
    const target = resolveMapClick(orderClickFeatures(exact, padded));
    assert.deepEqual(target, { kind: "property", id: "property-2" });
  });

  it("lets a cluster win over a region", () => {
    const exact = [
      feature(REGION_FILL_LAYER_ID, { id: "sharon" }),
      feature(CLUSTER_LAYER_ID, { cluster: true, cluster_id: 4 }, [35.1, 32.8]),
    ];
    const target = resolveMapClick(orderClickFeatures(exact, []));
    assert.deepEqual(target, { kind: "cluster", clusterId: 4, lng: 35.1, lat: 32.8 });
  });

  it("selects a region only when no marker was hit", () => {
    const exact = [feature(REGION_FILL_LAYER_ID, { id: "jerusalem" })];
    assert.deepEqual(resolveMapClick(orderClickFeatures(exact, [])), { kind: "region", id: "jerusalem" });
    assert.deepEqual(resolveMapClick([]), { kind: "empty" });
  });

  it("lets a municipality win over the region underneath it", () => {
    const exact = [
      feature(REGION_FILL_LAYER_ID, { id: "haifa" }),
      feature(MUNICIPALITY_FILL_LAYER_ID, { id: "muni-1" }),
    ];
    assert.deepEqual(resolveMapClick(exact), { kind: "municipality", id: "muni-1" });
  });

  it("pads the desktop marker target by 12px and keeps property layers interactive", () => {
    assert.equal(MARKER_HIT_BOX_PX, 12);
    assert.deepEqual(markerHitBounds({ x: 40, y: 50 }), [
      [28, 38],
      [52, 62],
    ]);
    assert.deepEqual(propertyMapInteractiveLayers(false), [CLUSTER_LAYER_ID, POINT_LAYER_ID]);
    assert.deepEqual(propertyMapInteractiveLayers(true).slice(0, 2), [CLUSTER_LAYER_ID, POINT_LAYER_ID]);
    assert.deepEqual(regionPickerInteractiveLayers(false, false), [REGION_FILL_LAYER_ID]);
    assert.deepEqual(regionPickerInteractiveLayers(true, false), []);
    assert.deepEqual(regionPickerInteractiveLayers(true, true), [MUNICIPALITY_FILL_LAYER_ID]);
  });

  it("keeps the property map wired to the marker-first resolver", () => {
    const source = readFileSync(new URL("../../components/map/property-map.tsx", import.meta.url), "utf8");
    assert.match(source, /orderClickFeatures/);
    assert.match(source, /markerHitBounds/);
    assert.match(source, /kind === "property"/);
    assert.match(source, /kind === "region"/);
  });
});
