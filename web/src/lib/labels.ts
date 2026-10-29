import type { Area, PropertyStatus, PropertyType } from "@/lib/types";

const propertyTypeLabels: Record<PropertyType, string> = {
  apartment: "דירה",
  house: "בית",
  plot: "מגרש",
  commercial: "מסחרי",
  other: "אחר",
};

const propertyStatusLabels: Record<PropertyStatus, string> = {
  new: "חדש",
  pending_approval: "ממתין לאישור",
  active: "פעיל",
  closed: "נסגר",
  not_relevant: "לא רלוונטי",
};

export function propertyTypeLabel(type: PropertyType): string {
  return propertyTypeLabels[type];
}

export function propertyStatusLabel(status: PropertyStatus): string {
  return propertyStatusLabels[status];
}

export function areaOptionLabel(area: Area): string {
  if (area.neighborhood) return `${area.city} — ${area.neighborhood}`;
  return `${area.city} — כל העיר`;
}

export function areaPlaceLabel(area: Area | null, city: string): string {
  if (!area) return city;
  if (area.neighborhood) return `${area.neighborhood}, ${area.city}`;
  return area.city;
}

export function daysLeftLabel(days: number): string {
  if (days > 1) return `נותרו ${days} ימים`;
  if (days === 1) return "נותר יום אחד";
  if (days === 0) return "מסתיים היום";
  return "פג תוקף";
}

/** Countdown to `auction_at`. `days_left` is record expiry and uses `daysLeftLabel`. */
export function auctionCountdownLabel(days: number | null): string {
  if (days === null) return "טרם נקבע מועד";
  if (days > 1) return `נותרו ${days} ימים`;
  if (days === 1) return "נותר יום אחד";
  if (days === 0) return "המכרז היום";
  return "המכרז עבר";
}

export function activeCountLabel(count: number): string {
  if (count === 1) return "נכס פעיל אחד";
  return `${count} נכסים פעילים`;
}

/** Desktop feed count. One property is singular; every other count uses נמצאו. */
export function foundPropertiesLabel(count: number): string {
  if (count === 1) return "נמצא נכס אחד";
  return `נמצאו ${count} נכסים`;
}
