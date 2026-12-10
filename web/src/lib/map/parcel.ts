/**
 * Parcel polygon geometry for the property-page mock map.
 * The general /map stays points-only; only a caller that passes a polygon draws one.
 */

import { pointBounds, type LngLatPoint } from "@/lib/map/fit";

export type MapParcelGeometry = {
  type: "MultiPolygon";
  /** [polygon][ring][lng, lat] in WGS84. */
  coordinates: [number, number][][][];
};

export function multiPolygonBounds(
  geometry: MapParcelGeometry,
): [[number, number], [number, number]] | null {
  const points: LngLatPoint[] = [];
  for (const polygon of geometry.coordinates) {
    for (const ring of polygon) {
      for (const [lng, lat] of ring) points.push({ lng, lat });
    }
  }
  return pointBounds(points);
}

/** Center of the bounding box. Used when the fixture has no centroid. */
export function multiPolygonCenter(geometry: MapParcelGeometry): LngLatPoint | null {
  const bounds = multiPolygonBounds(geometry);
  if (!bounds) return null;
  return {
    lng: (bounds[0][0] + bounds[1][0]) / 2,
    lat: (bounds[0][1] + bounds[1][1]) / 2,
  };
}
