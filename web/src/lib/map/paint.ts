import type {
  CircleLayerSpecification,
  ExpressionSpecification,
  FillLayerSpecification,
  LineLayerSpecification,
  SymbolLayerSpecification,
} from "mapbox-gl";
import { HEBREW_FONT } from "@/lib/map/hebrew-labels";

/** Screen pixels. Not a zoom expression, so the dot stays the same size at every zoom. */
export const POINT_RADIUS_PX = 8;
export const POINT_STROKE_PX = 2;
export const CLUSTER_CIRCLE_RADIUS_PX = 20;
/** GeoJSON cluster radius, in pixels. Nearby points share a bubble when zoomed out. */
export const CLUSTER_RADIUS_PX = 48;
export const CLUSTER_MAX_ZOOM = 16;

export const PROPERTY_SOURCE_ID = "properties";
export const CLUSTER_LAYER_ID = "property-clusters";
export const CLUSTER_COUNT_LAYER_ID = "property-cluster-count";
export const POINT_LAYER_ID = "property-points";

export const LIGHT_STYLE = "mapbox://styles/mapbox/light-v11";
export const SATELLITE_STYLE = "mapbox://styles/mapbox/satellite-streets-v12";

/** Country view when no property has a point. Properties are not only in Tel Aviv. */
export const ISRAEL_VIEW = { longitude: 35.05, latitude: 31.46, zoom: 7 } as const;

export type MapColors = {
  primary: string;
  surface: string;
  onPrimary: string;
};

/** Parcel fill on the property-page mock. Low enough that the basemap stays readable. */
export const PARCEL_FILL_OPACITY = 0.18;

export function parcelFillPaint(colors: MapColors): FillLayerSpecification["paint"] {
  return {
    "fill-color": colors.primary,
    "fill-opacity": PARCEL_FILL_OPACITY,
  };
}

export function parcelLinePaint(colors: MapColors): LineLayerSpecification["paint"] {
  return {
    "line-color": colors.primary,
    "line-width": 2,
  };
}

export function pointCirclePaint(colors: MapColors, selectedId: string | null): CircleLayerSpecification["paint"] {
  const strokeWidth = [
    "case",
    ["==", ["get", "id"], selectedId ?? ""],
    POINT_STROKE_PX + 1,
    POINT_STROKE_PX,
  ] as ExpressionSpecification;
  return {
    "circle-radius": POINT_RADIUS_PX,
    "circle-color": colors.primary,
    "circle-stroke-width": strokeWidth,
    "circle-stroke-color": colors.surface,
  };
}

export function clusterCirclePaint(colors: MapColors) {
  return {
    "circle-radius": CLUSTER_CIRCLE_RADIUS_PX,
    "circle-color": colors.primary,
    "circle-stroke-width": POINT_STROKE_PX,
    "circle-stroke-color": colors.surface,
  };
}

export function clusterCountLayout(): SymbolLayerSpecification["layout"] {
  return {
    "text-field": ["get", "point_count_abbreviated"] as ExpressionSpecification,
    "text-font": [HEBREW_FONT],
    "text-size": 12,
    "text-allow-overlap": true,
    "text-ignore-placement": true,
  };
}

export function clusterCountPaint(colors: MapColors) {
  return {
    "text-color": colors.onPrimary,
  };
}

/** Theme colors from the design tokens, so the dots are not a second palette. */
export function readMapColors(style: Pick<CSSStyleDeclaration, "getPropertyValue">): MapColors {
  const primary = style.getPropertyValue("--color-primary").trim();
  const surface = style.getPropertyValue("--color-surface").trim();
  const onPrimary = style.getPropertyValue("--color-primary-foreground").trim();
  if (!primary || !surface || !onPrimary) {
    throw new Error("Map colors are missing from the theme.");
  }
  return { primary, surface, onPrimary };
}
