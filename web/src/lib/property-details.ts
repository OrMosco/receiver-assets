import { formatDate, formatShekel, formatSqm } from "@/lib/format";

export const propertyDetailTypes = ["text", "number", "money", "area", "date"] as const;
export type PropertyDetailType = (typeof propertyDetailTypes)[number];

export type PropertyDetailItem = {
  label: string;
  value: string | number | null;
  type: PropertyDetailType;
  sourceLabel?: string | null;
};

/**
 * Lists of this length or shorter show every row.
 * Longer lists collapse to `DETAIL_PREVIEW_COUNT` until "הצג עוד".
 */
export const DETAIL_COLLAPSE_AFTER = 12;
export const DETAIL_PREVIEW_COUNT = 6;

const detailNumber = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });
const NUMERIC = /^-?\d+(?:\.\d+)?$/;

function formatDetailDate(value: string | number): string {
  const raw = String(value).trim();
  if (!raw) return raw;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return formatDate(raw);
}

function numericValue(value: string | number): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const stripped = value.replace(/[₪\s\u00A0\u200E\u200F\u202F]/g, "").replace(/,/g, "");
  if (!NUMERIC.test(stripped)) return null;
  const amount = Number(stripped);
  return Number.isFinite(amount) ? amount : null;
}

/**
 * Text is returned as written. Money uses ₪, area numbers use מ״ר.
 * An area phrase that is not a plain number (for example "כ-1,341 מ״ר ברוטו")
 * stays as the lawyer wrote it, so the unit is not appended twice.
 */
export function formatPropertyDetailValue(value: string | number, type: PropertyDetailType): string {
  if (type === "text") return String(value);
  if (type === "date") return formatDetailDate(value);
  const amount = numericValue(value);
  if (amount === null) return String(value);
  if (type === "money") return formatShekel(amount);
  if (type === "area") return formatSqm(amount);
  return detailNumber.format(amount);
}

export function formatPropertyDetail(item: PropertyDetailItem): string {
  if (!isPresentDetailValue(item.value)) return "";
  return formatPropertyDetailValue(item.value, item.type);
}

/** A missing, blank, or non-finite value is not shown. Zero is a real value. */
export function isPresentDetailValue(value: string | number | null | undefined): value is string | number {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "string") return false;
  return value.trim() !== "";
}

export function filledPropertyDetails(
  items: readonly PropertyDetailItem[],
): Array<PropertyDetailItem & { value: string | number }> {
  return items.flatMap((item) => {
    if (item.label.trim() === "" || !isPresentDetailValue(item.value)) return [];
    return [{ ...item, value: item.value }];
  });
}

export function detailListIsCollapsible(count: number): boolean {
  return count > DETAIL_COLLAPSE_AFTER;
}

export function visiblePropertyDetails<T>(items: readonly T[], expanded: boolean): readonly T[] {
  if (expanded || !detailListIsCollapsible(items.length)) return items;
  return items.slice(0, DETAIL_PREVIEW_COUNT);
}
