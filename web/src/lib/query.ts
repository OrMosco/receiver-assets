import { propertyTypes, type Area, type Property, type PropertyType } from "@/lib/types";

export type PropertyFilters = {
  areaId: string | null;
  /** Empty means every city. */
  cities: string[];
  /** Empty means every property type. */
  propertyTypes: PropertyType[];
};

export type CityFacet = { city: string; count: number };
export type TypeFacet = { type: PropertyType; count: number };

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
    if (filters.propertyTypes.length > 0 && !filters.propertyTypes.includes(property.property_type)) return false;
    if (filters.cities.length > 0 && !filters.cities.includes(property.city.trim())) return false;
    if (area && !propertyMatchesArea(property, area, areas)) return false;
    return true;
  });
}

/** Chips come from active listings only. A group is shown when it has at least two values. */
export function feedFacets(properties: readonly Pick<Property, "city" | "property_type">[]): {
  cities: CityFacet[];
  types: TypeFacet[];
} {
  const cityCounts = new Map<string, number>();
  const typeCounts = new Map<PropertyType, number>();
  for (const property of properties) {
    const city = property.city.trim();
    if (city) cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
    typeCounts.set(property.property_type, (typeCounts.get(property.property_type) ?? 0) + 1);
  }

  const cities = [...cityCounts.entries()]
    .map(([city, count]) => ({ city, count }))
    .sort((left, right) => left.city.localeCompare(right.city, "he") || right.count - left.count);
  const types = propertyTypes
    .filter((type) => typeCounts.has(type))
    .map((type) => ({ type, count: typeCounts.get(type) ?? 0 }));

  return { cities, types };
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
