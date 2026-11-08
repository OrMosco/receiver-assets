/**
 * View helpers for /properties/[id]. Pure, so the page logic is tested without
 * rendering. Rule (decision of 8/11/2026): a value we do not have yet shows
 * NO_DATA ("-"), so the layout stays fixed while data sources are connected.
 * The one exception is the viewing time (סיור בנכס), which is hidden when unknown.
 */

import type { AppraisalFacts } from "@/lib/appraisal";
import { formatRelative, formatShekelPerSqm } from "@/lib/format";
import { propertyTypeLabel } from "@/lib/labels";
import type { Property } from "@/lib/types";

export const NO_DATA = "-";

export type HeadlineStat = {
  /** The big value: "98.4", "4", "דירה", or NO_DATA. */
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

/** Type, area, rooms, floor. Appraisal values win over the listing row; missing values read NO_DATA. */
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
  return [
    { value: propertyTypeLabel(property.property_type), suffix: null, label: "סוג נכס" },
    { value: area !== null ? trimNumber(area) : NO_DATA, suffix: null, label: areaLabel },
    { value: rooms !== null ? trimNumber(rooms) : NO_DATA, suffix: null, label: "חדרים" },
    {
      value: floor === null ? NO_DATA : floor === 0 ? "קרקע" : String(floor),
      suffix: floor !== null && facts?.building_floors != null ? ` / ${facts.building_floors}` : null,
      label: "קומה",
    },
  ];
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
 * The market cards. Only the area average per m² exists in the data today; the
 * other three read NO_DATA until their source is connected.
 */
export function marketTiles(property: Pick<Property, "avg_price_per_sqm">): MarketTile[] {
  return [
    { label: "עסקאות בבניין", value: NO_DATA, note: "ב-3 השנים האחרונות" },
    { label: "ממוצע למ״ר בבניין", value: NO_DATA, note: "לפי עסקאות בבניין" },
    {
      label: "ממוצע למ״ר באזור",
      value: property.avg_price_per_sqm !== null ? formatShekelPerSqm(property.avg_price_per_sqm) : NO_DATA,
      note: "עסקאות דומות באזור",
    },
    { label: "מחיר דירה דומה באזור", value: NO_DATA, note: "עסקאות בשנים האחרונות" },
  ];
}

/** "פורסם לפני 2 ימים" from scanned_at. */
export function publishedLabel(scannedAt: string, now = Date.now()): string {
  const relative = formatRelative(scannedAt, now);
  return relative ? `פורסם ${relative}` : "פורסם";
}
