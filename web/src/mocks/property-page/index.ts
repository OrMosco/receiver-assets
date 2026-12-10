/**
 * Typed access to the property-page mock fixtures. Static data only; no DB access.
 * JSON imports widen string literals, so the casts below narrow them to the fixture types.
 */
import propertiesJson from "./properties.json";
import compsJson from "./comps.json";
import parcelsJson from "./parcels.geojson";
import type { MockComp, MockProperty, ParcelFeature, ParcelFeatureCollection } from "./types";

export const mockProperties = propertiesJson as unknown as MockProperty[];
export const mockComps = compsJson as unknown as MockComp[];
export const mockParcels = parcelsJson as unknown as ParcelFeatureCollection;

export function getMockProperty(id: string): MockProperty | undefined {
  return mockProperties.find((p) => p.id === id);
}

/** Comps for a property, sorted by rank. Optionally only "similar" or only "same_parcel". */
export function getMockComps(id: string, compType?: MockComp["comp_type"]): MockComp[] {
  return mockComps
    .filter((c) => c.listing_id === id && (compType === undefined || c.comp_type === compType))
    .sort((a, b) => a.rank - b.rank);
}

/** The parcel polygon feature for a property, or undefined if it has none (show the point). */
export function getMockParcel(id: string): ParcelFeature | undefined {
  return mockParcels.features.find((f) => f.properties.listing_id === id);
}

export * from "./types";
