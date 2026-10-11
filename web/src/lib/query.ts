import type { Area, Property, PropertyType } from "@/lib/types";

export type PropertyFilters = {
  areaId: string | null;
  propertyType: PropertyType | null;
};

/**
 * City-wide areas (neighborhood null) match every property in that city,
 * including neighborhood rows. A neighborhood area matches only that `area_id`.
 * Same city rule as `preference_matches_property`.
 */
export function propertyMatchesArea(
  property: Pick<Property, "area_id" | "city">,
  area: Area,
  areas: readonly Area[],
): boolean {
  if (area.neighborhood) return property.area_id === area.id;
  const propertyArea = areas.find((item) => item.id === property.area_id);
  const city = propertyArea?.city ?? property.city;
  return city.trim().toLowerCase() === area.city.trim().toLowerCase();
}

export function applyActiveFilters<T extends Property>(
  properties: readonly T[],
  filters: PropertyFilters,
  areas: readonly Area[],
): T[] {
  const area = filters.areaId ? (areas.find((item) => item.id === filters.areaId) ?? null) : null;
  if (filters.areaId && !area) return [];

  return properties.filter((property) => {
    if (property.status !== "active" || property.is_archived) return false;
    if (filters.propertyType && property.property_type !== filters.propertyType) return false;
    if (area && !propertyMatchesArea(property, area, areas)) return false;
    return true;
  });
}

/** Soonest auction first. Listings without a date sort last. */
export function compareAuctionAt(left: string | null, right: string | null): number {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return new Date(left).getTime() - new Date(right).getTime();
}

export function compareAreas(left: Area, right: Area): number {
  const byCity = left.city.localeCompare(right.city, "he");
  if (byCity !== 0) return byCity;
  if (left.neighborhood === null && right.neighborhood !== null) return -1;
  if (left.neighborhood !== null && right.neighborhood === null) return 1;
  return (left.neighborhood ?? "").localeCompare(right.neighborhood ?? "", "he");
}
