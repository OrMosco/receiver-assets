/**
 * Map rows are active `properties_with_days_left` records that have both
 * `lat` and `lng` (migration 016). A property with either coordinate missing
 * is left off the map. The geometry is one WGS84 point, never a parcel polygon.
 */

import type { PropertyListItem } from "@/lib/data/repository";

export type MapListing = PropertyListItem & {
  lat: number;
  lng: number;
};

export type PropertyFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: { id: string };
  }>;
};

function coordinatePair(
  lat: number | null | undefined,
  lng: number | null | undefined,
): { lat: number; lng: number } | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

/** Keeps a property only when both coordinates are a finite WGS84 pair. */
export function locatedPoint<T extends { lat?: number | null; lng?: number | null }>(
  property: T,
): (T & { lat: number; lng: number }) | null {
  const point = coordinatePair(property.lat, property.lng);
  if (!point) return null;
  return { ...property, lat: point.lat, lng: point.lng };
}

export function locatedProperties(properties: readonly PropertyListItem[]): MapListing[] {
  const listings: MapListing[] = [];
  for (const property of properties) {
    const located = locatedPoint(property);
    if (located) listings.push(located);
  }
  return listings;
}

export function toPropertyFeatures(listings: readonly MapListing[]): PropertyFeatureCollection {
  return {
    type: "FeatureCollection",
    features: listings.map((listing) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [listing.lng, listing.lat] },
      properties: { id: listing.id },
    })),
  };
}
