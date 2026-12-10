/**
 * Layers for the mock property map. Add a basemap by appending one entry.
 * The first entry is the default. Production /map does not read this file.
 *
 * `kind: "raster"` is a WMTS/XYZ tile template (`{z}`, `{x}`, `{y}`).
 * An orthophoto such as "אורתופוטו 2015" belongs here later; it is not listed yet.
 */

import type { StyleSpecification } from "mapbox-gl";
import { LIGHT_STYLE, SATELLITE_STYLE } from "@/lib/map/paint";

export type MockMapLayer = {
  id: string;
  labelHe: string;
  kind: "style" | "raster";
  /** Mapbox style URL. Required when kind is "style". */
  styleUrl?: string;
  /** XYZ/WMTS tile templates. Required when kind is "raster". */
  tiles?: readonly string[];
  attribution?: string;
  /** Mapbox styles need the public token. A raster can be drawn without one. */
  requiresToken?: boolean;
};

export const MOCK_PROPERTY_LAYERS = [
  {
    id: "satellite",
    labelHe: "לווין",
    kind: "style",
    styleUrl: SATELLITE_STYLE,
    requiresToken: true,
  },
  {
    id: "map",
    labelHe: "מפה",
    kind: "style",
    styleUrl: LIGHT_STYLE,
    requiresToken: true,
  },
] as const satisfies readonly MockMapLayer[];

export type MockMapLayerId = (typeof MOCK_PROPERTY_LAYERS)[number]["id"];

/** First entry is what the mock map opens on. */
export function defaultMockMapLayer(layers: readonly MockMapLayer[] = MOCK_PROPERTY_LAYERS): MockMapLayer {
  const first = layers[0];
  if (!first) throw new Error("The mock map needs at least one layer.");
  return first;
}

export function mockMapLayerById(layers: readonly MockMapLayer[], id: string): MockMapLayer {
  return layers.find((layer) => layer.id === id) ?? defaultMockMapLayer(layers);
}

/** True when every layer needs a Mapbox token, so a missing token means no map. */
export function mockMapNeedsToken(layers: readonly MockMapLayer[]): boolean {
  return layers.every((layer) => layer.requiresToken !== false);
}

/** Style URL, or a one-layer style whose only paint is the raster. */
export function mapStyleForLayer(layer: MockMapLayer): string | StyleSpecification {
  if (layer.kind === "style") {
    if (!layer.styleUrl) throw new Error(`Map layer ${layer.id} is missing styleUrl.`);
    return layer.styleUrl;
  }
  const sourceId = `mock-raster-${layer.id}`;
  return {
    version: 8,
    sources: {
      [sourceId]: {
        type: "raster",
        tiles: [...(layer.tiles ?? [])],
        tileSize: 256,
        attribution: layer.attribution ?? "",
      },
    },
    layers: [{ id: sourceId, type: "raster", source: sourceId }],
  };
}
