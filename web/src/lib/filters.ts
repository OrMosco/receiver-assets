import type { PropertyFilters } from "@/lib/query";
import { isPropertyType, type PropertyType } from "@/lib/types";
import { isUuid } from "@/lib/validate";

export type FeedView = "cards" | "list";

const CITY_MAX_LENGTH = 80;

export function cityFromSearchParam(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const city = value.trim();
  if (!city || city.length > CITY_MAX_LENGTH) return null;
  return city;
}

export function filtersFromSearchParams(
  searchParams: Record<string, string | string[] | undefined>,
): PropertyFilters {
  const area = firstString(searchParams.area);
  const type = firstString(searchParams.type);
  return {
    areaId: area && isUuid(area) ? area : null,
    city: cityFromSearchParam(firstString(searchParams.city)),
    propertyType: isPropertyType(type) ? type : null,
  };
}

export function viewFromSearchParams(
  searchParams: Record<string, string | string[] | undefined>,
): FeedView {
  return firstString(searchParams.view) === "list" ? "list" : "cards";
}

export function feedHref(options: {
  areaId?: string | null;
  city?: string | null;
  propertyType?: PropertyType | null;
  view?: FeedView | null;
}): string {
  const params = new URLSearchParams();
  if (options.areaId) params.set("area", options.areaId);
  if (options.city) params.set("city", options.city);
  if (options.propertyType) params.set("type", options.propertyType);
  if (options.view === "list") params.set("view", "list");
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

function firstString(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
