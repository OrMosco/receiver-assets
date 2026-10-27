import type { PropertyFilters } from "@/lib/query";
import { isPropertyType, type PropertyType } from "@/lib/types";
import { isUuid } from "@/lib/validate";

export type FeedView = "cards" | "list";

/** Survives a visit to `/` with no `view` param. The query param still wins when it is set. */
export const FEED_VIEW_STORAGE_KEY = "receiver-feed-view";

export function feedViewStorageValue(value: string | null | undefined): FeedView | null {
  if (value === "list" || value === "cards") return value;
  return null;
}

/**
 * An explicit `view` query value wins, including an unrecognized one (treated as cards).
 * A missing param uses the stored choice, then cards.
 */
export function resolveFeedView(
  urlView: string | null | undefined,
  storedView: string | null | undefined,
): FeedView {
  if (typeof urlView === "string" && urlView.length > 0) {
    return urlView === "list" ? "list" : "cards";
  }
  return feedViewStorageValue(storedView) ?? "cards";
}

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
  const cities = unique(
    many(searchParams.city)
      .map((value) => cityFromSearchParam(value))
      .filter((value): value is string => value !== null),
  );
  const propertyTypes = unique(many(searchParams.type).filter(isPropertyType));
  return {
    areaId: area && isUuid(area) ? area : null,
    cities,
    propertyTypes,
  };
}

export function viewFromSearchParams(
  searchParams: Record<string, string | string[] | undefined>,
): FeedView {
  return resolveFeedView(firstString(searchParams.view), null);
}

export function feedHref(options: {
  areaId?: string | null;
  city?: string | null;
  cities?: readonly string[] | null;
  propertyType?: PropertyType | null;
  propertyTypes?: readonly PropertyType[] | null;
  view?: FeedView | null;
}): string {
  const params = new URLSearchParams();
  if (options.areaId) params.set("area", options.areaId);
  const cities = options.cities ?? (options.city ? [options.city] : []);
  for (const city of cities) {
    if (city) params.append("city", city);
  }
  const propertyTypes = options.propertyTypes ?? (options.propertyType ? [options.propertyType] : []);
  for (const propertyType of propertyTypes) params.append("type", propertyType);
  if (options.view === "list" || options.view === "cards") params.set("view", options.view);
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

function firstString(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function many(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.length > 0) return [value];
  return [];
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}
