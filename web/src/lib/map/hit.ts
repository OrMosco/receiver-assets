/**
 * Click resolution for the property map.
 * Marker hits win over a region polygon under the same cursor. A mouse click
 * is one pixel, so a near-miss on the 8px dot is retried inside a 12px box
 * (the desktop fix from PR 48) before the click is allowed to select a region.
 * The cluster-count symbol layer stays out of the hit test.
 */

import { CLUSTER_LAYER_ID, POINT_LAYER_ID } from "@/lib/map/paint";
import { MUNICIPALITY_FILL_LAYER_ID, REGION_FILL_LAYER_ID } from "@/lib/regions/paint";

export const MARKER_HIT_BOX_PX = 12;

export const PROPERTY_CLICK_LAYER_IDS = [CLUSTER_LAYER_ID, POINT_LAYER_ID] as const;

export type ClickFeature = {
  layerId: string;
  properties: Record<string, unknown>;
  geometryType: string;
  coordinates: unknown[];
};

export type MapClickTarget =
  | { kind: "cluster"; clusterId: number; lng: number; lat: number }
  | { kind: "property"; id: string }
  | { kind: "region"; id: string }
  | { kind: "municipality"; id: string }
  | { kind: "empty" };

export function isPropertyClickLayer(layerId: string): boolean {
  return layerId === CLUSTER_LAYER_ID || layerId === POINT_LAYER_ID;
}

export function propertyMapInteractiveLayers(regionsReady: boolean): string[] {
  return regionsReady
    ? [CLUSTER_LAYER_ID, POINT_LAYER_ID, REGION_FILL_LAYER_ID]
    : [CLUSTER_LAYER_ID, POINT_LAYER_ID];
}

export function regionPickerInteractiveLayers(drilling: boolean, municipalitiesReady: boolean): string[] {
  if (drilling) return municipalitiesReady ? [MUNICIPALITY_FILL_LAYER_ID] : [];
  return [REGION_FILL_LAYER_ID];
}

export function markerHitBounds(point: { x: number; y: number }): [[number, number], [number, number]] {
  return [
    [point.x - MARKER_HIT_BOX_PX, point.y - MARKER_HIT_BOX_PX],
    [point.x + MARKER_HIT_BOX_PX, point.y + MARKER_HIT_BOX_PX],
  ];
}

export function hoveredFeatureId(features: readonly unknown[], layerId: string): string | null {
  for (const feature of features) {
    const read = readClickFeature(feature);
    if (!read || read.layerId !== layerId) continue;
    const id = read.properties.id;
    if (typeof id === "string" && id.length > 0) return id;
  }
  return null;
}

export function readClickFeature(feature: unknown): ClickFeature | null {
  if (!feature || typeof feature !== "object") return null;
  const record = feature as {
    layer?: { id?: unknown };
    properties?: unknown;
    geometry?: { type?: unknown; coordinates?: unknown };
  };
  const layerId = typeof record.layer?.id === "string" ? record.layer.id : "";
  if (!layerId || !record.properties || typeof record.properties !== "object") return null;
  const geometry = record.geometry;
  if (!geometry || typeof geometry.type !== "string" || !Array.isArray(geometry.coordinates)) return null;
  return {
    layerId,
    properties: record.properties as Record<string, unknown>,
    geometryType: geometry.type,
    coordinates: geometry.coordinates,
  };
}

/**
 * Property features come first. When the exact pixel missed the dot, the
 * padded property query supplies them and still outranks a region fill that
 * the exact query did return.
 */
export function orderClickFeatures(
  exact: readonly ClickFeature[],
  paddedPropertyHits: readonly ClickFeature[],
): ClickFeature[] {
  const exactProperties = exact.filter((feature) => isPropertyClickLayer(feature.layerId));
  const properties =
    exactProperties.length > 0
      ? exactProperties
      : paddedPropertyHits.filter((feature) => isPropertyClickLayer(feature.layerId));
  const rest = exact.filter((feature) => !isPropertyClickLayer(feature.layerId));
  return [...properties, ...rest];
}

export function resolveMapClick(features: readonly ClickFeature[]): MapClickTarget {
  for (const feature of features) {
    if (!isPropertyClickLayer(feature.layerId)) continue;
    const clusterFlag = feature.properties.cluster;
    if (clusterFlag === true || clusterFlag === "true") {
      const clusterId = Number(feature.properties.cluster_id);
      if (!Number.isInteger(clusterId) || feature.geometryType !== "Point") continue;
      const [lng, lat] = feature.coordinates;
      if (typeof lng !== "number" || typeof lat !== "number") continue;
      return { kind: "cluster", clusterId, lng, lat };
    }
    const id = feature.properties.id;
    if (typeof id === "string" && id.length > 0) return { kind: "property", id };
  }
  for (const feature of features) {
    if (feature.layerId !== MUNICIPALITY_FILL_LAYER_ID) continue;
    const id = featureId(feature);
    if (id) return { kind: "municipality", id };
  }
  for (const feature of features) {
    if (feature.layerId !== REGION_FILL_LAYER_ID) continue;
    const id = featureId(feature);
    if (id) return { kind: "region", id };
  }
  return { kind: "empty" };
}

function featureId(feature: ClickFeature): string | null {
  const id = feature.properties.id;
  return typeof id === "string" && id.length > 0 ? id : null;
}
