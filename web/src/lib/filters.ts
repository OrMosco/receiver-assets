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

/** Caps `?q` so a pasted paragraph cannot become the whole URL. */
export const FEED_QUERY_MAX_LENGTH = 80;

/** Trimmed empty values become "". Longer values are clipped, not rejected. */
export function queryFromSearchParam(value: string | null | undefined): string {
  if (typeof value !== "string") return "";
  const clipped = value.slice(0, FEED_QUERY_MAX_LENGTH);
  if (!clipped.trim()) return "";
  return clipped;
}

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
    q: queryFromSearchParam(firstString(searchParams.q)),
    saved: firstString(searchParams.saved) === "1",
  };
}

/** Repeat keys (`city`, `type`) stay lists. A single value stays a string. */
export function searchParamsToRecord(params: URLSearchParams): Record<string, string | string[]> {
  const grouped = new Map<string, string[]>();
  for (const [key, value] of params.entries()) {
    const current = grouped.get(key);
    if (current) current.push(value);
    else grouped.set(key, [value]);
  }
  const record: Record<string, string | string[]> = {};
  for (const [key, values] of grouped) {
    record[key] = values.length === 1 ? values[0] : values;
  }
  return record;
}

export function filtersFromUrlSearchParams(params: URLSearchParams): PropertyFilters {
  return filtersFromSearchParams(searchParamsToRecord(params));
}

/** Empty selection keeps the category name. One value names it. Two or more count. */
export function selectionChipLabel(category: string, selected: readonly string[]): string {
  if (selected.length === 0) return category;
  if (selected.length === 1) return `${category}: ${selected[0]}`;
  return `${selected.length} נבחרו`;
}

export function hasFeedFilters(filters: PropertyFilters): boolean {
  return Boolean(
    filters.areaId ||
      filters.cities.length > 0 ||
      filters.propertyTypes.length > 0 ||
      (filters.q && filters.q.trim()) ||
      filters.saved,
  );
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
  q?: string | null;
  /** Client favorites filter. `1` in the URL. Not applied on the server. */
  saved?: boolean | null;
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
  const q = options.q?.trim() ?? "";
  if (q) params.set("q", q.slice(0, FEED_QUERY_MAX_LENGTH));
  if (options.saved) params.set("saved", "1");
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

/** Live property map. The phone pill and the desktop map link both use this. */
export const MAP_ROUTE = "/map";

/**
 * Same query string as the feed (`city`, `type`, `q`, `saved`, `view`, `area`).
 * The map page does not apply those filters; they stay in the URL.
 */
export function mapHref(search: string): string {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const query = new URLSearchParams(raw).toString();
  return query ? `${MAP_ROUTE}?${query}` : MAP_ROUTE;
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

/** A dropdown gets a search box only when its list is long. A short list is just a list. */
export const OPTION_SEARCH_MIN = 9;

export function needsOptionSearch(optionCount: number): boolean {
  return optionCount >= OPTION_SEARCH_MIN;
}
