/**
 * View helpers for /properties/[id]. Pure, so the page logic is tested without
 * rendering. Rule (decision of 8/11/2026): a value we do not have is not shown
 * at all; a section with nothing in it is hidden. When a source such as the
 * appraisal provides the data, it appears.
 */

import type { AppraisalFacts } from "@/lib/appraisal";
import { formatRelative, formatShekelPerSqm } from "@/lib/format";
import { propertyTypeLabel } from "@/lib/labels";
import type { Property } from "@/lib/types";

export type HeadlineStat = {
  /** The big value: "98.4", "4", "דירה". */
  value: string;
  /** Smaller text right after the value, such as " / 5" for the floor. */
  suffix: string | null;
  label: string;
};

function trimNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function roomsFromNameNumber(name: string | null): number | null {
  const match = name?.match(/(\d+(?:[.,]\d)?)\s*חדרים/);
  if (!match?.[1]) return null;
  const parsed = Number(match[1].replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

type StatsProperty = Pick<Property, "property_type" | "size_sqm" | "name"> & { rooms?: number | null };

/** Type, then area, rooms, and floor when known. Appraisal values win over the listing row. */
export function headlineStats(property: StatsProperty, facts: AppraisalFacts | null): HeadlineStat[] {
  const area = facts?.registered_area_sqm ?? property.size_sqm ?? facts?.gross_area_sqm ?? null;
  const areaLabel =
    facts?.registered_area_sqm != null && facts.gross_area_sqm != null
      ? `מ״ר רשום · ${trimNumber(facts.gross_area_sqm)} ברוטו`
      : facts?.registered_area_sqm != null
        ? "מ״ר רשום"
        : "מ״ר";
  const rooms = property.rooms ?? facts?.rooms ?? roomsFromNameNumber(property.name);
  const floor = facts?.floor ?? null;
  const stats: HeadlineStat[] = [{ value: propertyTypeLabel(property.property_type), suffix: null, label: "סוג נכס" }];
  if (area !== null) stats.push({ value: trimNumber(area), suffix: null, label: areaLabel });
  if (rooms !== null) stats.push({ value: trimNumber(rooms), suffix: null, label: "חדרים" });
  if (floor !== null) {
    stats.push({
      value: floor === 0 ? "קרקע" : String(floor),
      suffix: facts?.building_floors != null ? ` / ${facts.building_floors}` : null,
      label: "קומה",
    });
  }
  return stats;
}

/** "גוש 6712 חלקה 254 תת-חלקה 4", or null unless both גוש and חלקה are known. */
export function parcelLine(
  gush: number | null | undefined,
  helka: number | null | undefined,
  subHelka: number | null | undefined,
): string | null {
  if (gush == null || helka == null) return null;
  const line = `גוש ${gush} חלקה ${helka}`;
  return subHelka != null ? `${line} תת-חלקה ${subHelka}` : line;
}

export const documentTypeLabels: Record<string, string> = {
  appraisal: "שומת שמאי",
  registry_extract: "נסח טאבו",
  floor_plan: "תשריט",
  rights_calc: "חישוב זכויות",
  areas_table: "טבלת שטחים",
  tender: "מסמכי המכרז",
  other: "מסמך",
};

export type PublicDocument = { id: string; doc_type: string; file_name: string };

export type DocumentChip = { key: string; label: string; href: string; external: boolean };

/**
 * One chip per approved document, labelled by type, each downloading through
 * /api/property-documents/[id]?download=1. The listing's own `document_url`
 * (the tender link from the ad) comes first when there is one.
 */
export function documentChips(documents: readonly PublicDocument[], documentUrl: string | null): DocumentChip[] {
  const chips: DocumentChip[] = [];
  if (documentUrl) chips.push({ key: "tender-link", label: "מסמך המכרז", href: documentUrl, external: true });
  const seen = new Map<string, number>();
  for (const doc of documents) {
    const base = documentTypeLabels[doc.doc_type] ?? documentTypeLabels.other;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    chips.push({
      key: doc.id,
      label: count > 1 ? `${base} ${count}` : base,
      href: `/api/property-documents/${doc.id}?download=1`,
      external: false,
    });
  }
  return chips;
}

export type MarketTile = { label: string; value: string; note: string };

/**
 * The market cards that have a value. Today only the area average per m² is in
 * the data. Building transactions, the building average, and a similar flat's
 * price join this list when their source is connected.
 */
export function marketTiles(property: Pick<Property, "avg_price_per_sqm">): MarketTile[] {
  const tiles: MarketTile[] = [];
  if (property.avg_price_per_sqm !== null) {
    tiles.push({
      label: "ממוצע למ״ר באזור",
      value: formatShekelPerSqm(property.avg_price_per_sqm),
      note: "עסקאות דומות באזור",
    });
  }
  return tiles;
}

/** "פורסם לפני 2 ימים" from scanned_at. */
export function publishedLabel(scannedAt: string, now = Date.now()): string {
  const relative = formatRelative(scannedAt, now);
  return relative ? `פורסם ${relative}` : "פורסם";
}

type SimilarCandidate = Pick<Property, "id" | "city" | "property_type" | "auction_at">;

/**
 * Up to `limit` other active listings for the "נכסים דומים" row: same city and
 * type first, then same city, then same type. Within a rank, the nearest
 * auction first and listings without a date last. Nothing else is shown.
 */
export function similarListings<T extends SimilarCandidate>(all: readonly T[], current: SimilarCandidate, limit = 3): T[] {
  const city = current.city.trim();
  const rank = (item: T): number => {
    const sameCity = item.city.trim() === city;
    const sameType = item.property_type === current.property_type;
    if (sameCity && sameType) return 0;
    if (sameCity) return 1;
    if (sameType) return 2;
    return 3;
  };
  const time = (item: T): number => (item.auction_at ? Date.parse(item.auction_at) : Number.POSITIVE_INFINITY);
  return all
    .filter((item) => item.id !== current.id && rank(item) < 3)
    .sort((a, b) => rank(a) - rank(b) || time(a) - time(b) || (a.id < b.id ? -1 : 1))
    .slice(0, limit);
}
