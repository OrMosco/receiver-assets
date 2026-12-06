import type { PropertyListItem } from "@/lib/data/repository";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import { safeImageUrl } from "@/lib/site-chat/cards";
import { formatShekel } from "@/lib/format";
import { propertyTypeLabel } from "@/lib/labels";
import { propertyTypes, type PropertyType } from "@/lib/types";

/**
 * "Available" (Or, 03/12/2026) = the published submission deadline (`auction_at`) is still ahead.
 * A listing without a published date is still open but flagged as unset.
 */
export type Deadline = "open" | "unset" | "passed";

export function deadlineState(property: Pick<PropertyListItem, "auction_at">, now = Date.now()): Deadline {
  if (!property.auction_at) return "unset";
  const at = Date.parse(property.auction_at);
  if (!Number.isFinite(at)) return "unset";
  return at < now ? "passed" : "open";
}

/** What the chat UI renders per listing. An allowlist: no lawyer contact, receiver id or legacy market columns. */
export type ChatCard = {
  id: string;
  url: string;
  title: string;
  address: string;
  city: string;
  typeLabel: string;
  rooms: number | null;
  sizeSqm: number | null;
  minPrice: number | null;
  auctionAt: string | null;
  deadline: Deadline;
  imageUrl?: string | null;
  imageIllustrative?: boolean;
  daysToAuction?: number | null;
};

export function toCard(property: PropertyListItem, now = Date.now()): ChatCard {
  return {
    id: property.id,
    url: `/properties/${property.id}`,
    title: property.name ?? property.address,
    address: property.address,
    city: property.city.trim(),
    typeLabel: propertyTypeLabel(property.property_type),
    rooms: property.rooms ?? null,
    sizeSqm: property.size_sqm,
    minPrice: property.min_price,
    auctionAt: property.auction_at,
    deadline: deadlineState(property, now),
    imageUrl: safeImageUrl(property.image_url),
    imageIllustrative: property.image_is_illustrative ?? false,
    daysToAuction: property.days_to_auction ?? null,
  };
}

export const typeWords: Record<PropertyType, RegExp> = {
  apartment: /דיר(?:ה|ות)|פנטהאוז|דופלקס|apartment/iu,
  house: /(?:^|[\s,])(?:ה|ב)?(?:בית|בתים)(?:$|[\s,?.!])|וילה|וילות|קוטג|דו[ -]?משפחתי|house/iu,
  plot: /מגרש|מגרשים|קרקע|קרקעות|plot|land/iu,
  commercial: /מסחרי|מסחר|חנות|חנויות|משרד|משרדים|מבנה תעשייה|commercial|office/iu,
  other: /(?!)/u,
};

export type SearchFilters = {
  cities?: string[];
  propertyTypes?: PropertyType[];
  roomsMin?: number;
  roomsMax?: number;
  minPriceMin?: number;
  minPriceMax?: number;
  /** Default "open": listings whose deadline has not passed (open + unset). */
  deadline?: "open" | "passed" | "any";
  sort?: "deadline_soonest" | "price_asc" | "price_desc";
  limit?: number;
};

export type SearchResult = {
  totalCount: number;
  /** Matching listings whose deadline already passed (shown only when asked). */
  passedCount: number;
  items: ChatCard[];
  /** Full rows behind `items`, for the rich records. */
  properties: PropertyListItem[];
  appliedFiltersHe: string[];
};

function matchesDeadline(state: Deadline, wanted: SearchFilters["deadline"]) {
  if (wanted === "any") return true;
  if (wanted === "passed") return state === "passed";
  return state !== "passed";
}

export function searchListings(listings: readonly PropertyListItem[], filters: SearchFilters, now = Date.now()): SearchResult {
  const cities = filters.cities?.map(city => city.trim()) ?? [];
  const types = filters.propertyTypes ?? [];
  const base = listings.filter(property => {
    if (property.status !== "active" || property.is_archived) return false;
    if (cities.length && !cities.includes(property.city.trim())) return false;
    if (types.length && !types.includes(property.property_type)) return false;
    const rooms = property.rooms ?? null;
    if (filters.roomsMin !== undefined && (rooms === null || rooms < filters.roomsMin)) return false;
    if (filters.roomsMax !== undefined && (rooms === null || rooms > filters.roomsMax)) return false;
    const price = property.min_price;
    if (filters.minPriceMin !== undefined && (price === null || price < filters.minPriceMin)) return false;
    if (filters.minPriceMax !== undefined && (price === null || price > filters.minPriceMax)) return false;
    return true;
  });
  const wanted = filters.deadline ?? "open";
  const matched = base.filter(property => matchesDeadline(deadlineState(property, now), wanted));
  const passedCount = wanted === "open" ? base.filter(property => deadlineState(property, now) === "passed").length : 0;
  const sort = filters.sort ?? "deadline_soonest";
  const sorted = [...matched].sort((left, right) => {
    if (sort === "price_asc" || sort === "price_desc") {
      const a = left.min_price ?? Number.POSITIVE_INFINITY;
      const b = right.min_price ?? Number.POSITIVE_INFINITY;
      return sort === "price_asc" ? a - b : (right.min_price ?? -1) - (left.min_price ?? -1);
    }
    const a = left.auction_at ? Date.parse(left.auction_at) : Number.POSITIVE_INFINITY;
    const b = right.auction_at ? Date.parse(right.auction_at) : Number.POSITIVE_INFINITY;
    return wanted === "passed" ? b - a : a - b;
  });
  const limit = Math.min(Math.max(filters.limit ?? 5, 1), 10);
  const applied: string[] = [];
  if (types.length) applied.push(types.map(propertyTypeLabel).join(" / "));
  if (cities.length) applied.push(cities.join(" / "));
  if (filters.roomsMin !== undefined || filters.roomsMax !== undefined) {
    applied.push(filters.roomsMin === filters.roomsMax ? `${filters.roomsMin} חדרים`
      : `${filters.roomsMin ?? ""}–${filters.roomsMax ?? ""} חדרים`);
  }
  if (filters.minPriceMax !== undefined) applied.push(`עד ${formatShekel(filters.minPriceMax)}`);
  if (filters.minPriceMin !== undefined) applied.push(`מ-${formatShekel(filters.minPriceMin)}`);
  applied.push(wanted === "passed" ? "המועד עבר" : wanted === "any" ? "כל המועדים" : "מועד ההגשה פתוח");
  const top = sorted.slice(0, limit);
  return { totalCount: matched.length, passedCount, items: top.map(property => toCard(property, now)), properties: top, appliedFiltersHe: applied };
}

export const inventorySource = "מודעות הכינוס באתר";

/** Summary facts for a search; per-listing records come from records.ts. */
export function searchSummaryFacts(result: SearchResult): EvidenceFact[] {
  const scope = result.appliedFiltersHe.join(", ");
  const facts: EvidenceFact[] = [{
    id: "search_summary", tool: "search_properties", kind: "fact", source: inventorySource,
    text: result.totalCount === 0
      ? `לא מצאתי באתר נכסים פעילים שמתאימים לחיפוש (${scope}).`
      : result.totalCount === 1
        ? `מצאתי באתר נכס אחד שמתאים לחיפוש (${scope}).`
        : `מצאתי באתר ${result.totalCount} נכסים שמתאימים לחיפוש (${scope}).`,
  }];
  if (result.passedCount > 0) {
    facts.push({
      id: "search_passed", tool: "search_properties", kind: "fact", source: inventorySource,
      text: result.passedCount === 1
        ? "יש באתר עוד נכס מתאים אחד שמועד הגשת ההצעות שלו כבר עבר."
        : `יש באתר עוד ${result.passedCount} נכסים מתאימים שמועד הגשת ההצעות שלהם כבר עבר.`,
    });
  }
  return facts;
}

export function isPropertyType(value: string): value is PropertyType {
  return (propertyTypes as readonly string[]).includes(value);
}
