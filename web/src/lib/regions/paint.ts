import type { ExpressionSpecification, FillLayerSpecification, LineLayerSpecification, SymbolLayerSpecification } from "mapbox-gl";
import { HEBREW_FONT } from "@/lib/map/hebrew-labels";

export const REGION_SOURCE_ID = "regions";
export const REGION_FILL_LAYER_ID = "region-fill";
export const REGION_LINE_LAYER_ID = "region-line";
export const REGION_LABEL_SOURCE_ID = "region-labels";
export const REGION_LABEL_LAYER_ID = "region-labels";

export const MUNICIPALITY_SOURCE_ID = "municipalities";
export const MUNICIPALITY_FILL_LAYER_ID = "municipality-fill";
export const MUNICIPALITY_LINE_LAYER_ID = "municipality-line";

/** Resting fill is a faint brand wash. Hover and selection stay the same violet. */
export const REGION_FILL_REST = 0.08;
export const REGION_FILL_HOVER = 0.24;
export const REGION_FILL_SELECTED = 0.18;
export const REGION_LINE_REST = 0.55;
export const REGION_LINE_HOVER = 1;
export const REGION_LINE_SELECTED = 0.9;
export const REGION_LINE_WIDTH_REST = 1;
export const REGION_LINE_WIDTH_ACTIVE = 2;

export const MUNICIPALITY_FILL_REST = 0.05;
export const MUNICIPALITY_FILL_HOVER = 0.22;
export const MUNICIPALITY_FILL_SELECTED = 0.32;

export type RegionColors = {
  primary: string;
  surface: string;
  title: string;
};

export function readRegionColors(style: Pick<CSSStyleDeclaration, "getPropertyValue">): RegionColors {
  const primary = style.getPropertyValue("--color-primary").trim();
  const surface = style.getPropertyValue("--color-surface").trim();
  const title = style.getPropertyValue("--color-title").trim();
  if (!primary || !surface || !title) {
    throw new Error("Map colors are missing from the theme.");
  }
  return { primary, surface, title };
}

export function regionFillPaint(
  colors: RegionColors,
  hoveredId: string | null,
  selectedIds: readonly string[],
): FillLayerSpecification["paint"] {
  return {
    "fill-color": colors.primary,
    "fill-opacity": highlightValue(hoveredId, selectedIds, REGION_FILL_REST, REGION_FILL_HOVER, REGION_FILL_SELECTED),
  };
}

export function regionLinePaint(
  colors: RegionColors,
  hoveredId: string | null,
  selectedIds: readonly string[],
): LineLayerSpecification["paint"] {
  return {
    "line-color": colors.primary,
    "line-opacity": highlightValue(hoveredId, selectedIds, REGION_LINE_REST, REGION_LINE_HOVER, REGION_LINE_SELECTED),
    "line-width": highlightValue(
      hoveredId,
      selectedIds,
      REGION_LINE_WIDTH_REST,
      REGION_LINE_WIDTH_ACTIVE,
      REGION_LINE_WIDTH_ACTIVE,
    ),
  };
}

export function regionLineLayout(): LineLayerSpecification["layout"] {
  return { "line-join": "round", "line-cap": "round" };
}

export function regionLabelLayout(): SymbolLayerSpecification["layout"] {
  return {
    "text-field": ["get", "name_he"],
    "text-font": [HEBREW_FONT],
    "text-size": 12,
    "text-max-width": 8,
    "text-allow-overlap": false,
    "text-padding": 4,
  };
}

export function regionLabelPaint(colors: RegionColors): SymbolLayerSpecification["paint"] {
  return {
    "text-color": colors.title,
    "text-halo-color": colors.surface,
    "text-halo-width": 1,
  };
}

export function municipalityFillPaint(
  colors: RegionColors,
  hoveredId: string | null,
  selectedIds: readonly string[],
): FillLayerSpecification["paint"] {
  return {
    "fill-color": colors.primary,
    "fill-opacity": highlightValue(
      hoveredId,
      selectedIds,
      MUNICIPALITY_FILL_REST,
      MUNICIPALITY_FILL_HOVER,
      MUNICIPALITY_FILL_SELECTED,
    ),
  };
}

export function municipalityLinePaint(colors: RegionColors): LineLayerSpecification["paint"] {
  return {
    "line-color": colors.primary,
    "line-width": REGION_LINE_WIDTH_REST,
    "line-opacity": REGION_LINE_SELECTED,
  };
}

function highlightValue(
  hoveredId: string | null,
  selectedIds: readonly string[],
  resting: number,
  hovered: number,
  selected: number,
): number | ExpressionSpecification {
  const selectedMatch: number | ExpressionSpecification =
    selectedIds.length === 0
      ? resting
      : ["match", ["get", "id"], [...selectedIds], selected, resting];
  if (!hoveredId) return selectedMatch;
  return ["case", ["==", ["get", "id"], hoveredId], hovered, selectedMatch];
}
