/** Place labels prefer Hebrew, then the default name. Mapbox tiles expose both. */
export const HEBREW_TEXT_FIELD = ["coalesce", ["get", "name_he"], ["get", "name"]] as const;

/** Mapbox hosts this family, and it contains Hebrew glyphs. */
export const HEBREW_FONT = "Arial Unicode MS Regular";

export type StyleLayerLike = {
  id: string;
  type: string;
  layout?: Record<string, unknown> | null;
};

/** Symbol layers whose text already refers to a place name. Shields that use `ref` stay put. */
export function placeNameLayerIds(
  layers: readonly StyleLayerLike[],
  skipIds: readonly string[] = [],
): string[] {
  const skip = new Set(skipIds);
  return layers.flatMap((layer) => {
    if (skip.has(layer.id) || layer.type !== "symbol" || !layer.layout) return [];
    const field = layer.layout["text-field"];
    if (field == null) return [];
    if (!JSON.stringify(field).includes("name")) return [];
    return [layer.id];
  });
}

/**
 * Append the Hebrew font to a literal stack. Data-driven font expressions are
 * left alone (`null`). A stack that already includes the font needs no change.
 */
export function fontStackWithHebrew(font: unknown): string[] | null {
  if (!Array.isArray(font) || font.length === 0) return [HEBREW_FONT];
  if (!font.every((item) => typeof item === "string")) return null;
  if (font.includes(HEBREW_FONT)) return null;
  return [...font, HEBREW_FONT];
}

export function applyHebrewPlaceNames(
  map: {
    getStyle: () => { layers?: StyleLayerLike[] } | null | undefined;
    setLayoutProperty: (
      layerId: string,
      name: "text-field" | "text-font",
      value: readonly unknown[],
    ) => void;
  },
  skipIds: readonly string[] = [],
): void {
  const layers = map.getStyle()?.layers ?? [];
  for (const id of placeNameLayerIds(layers, skipIds)) {
    const layer = layers.find((item) => item.id === id);
    try {
      map.setLayoutProperty(id, "text-field", [...HEBREW_TEXT_FIELD]);
    } catch {
      continue;
    }
    const nextFont = fontStackWithHebrew(layer?.layout?.["text-font"]);
    if (!nextFont) continue;
    try {
      map.setLayoutProperty(id, "text-font", nextFont);
    } catch {
      // The label text is already the Hebrew name. Keep the style's own font.
    }
  }
}
