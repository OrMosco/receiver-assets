/**
 * Approved appraisal facts from `property_appraisal_facts_public` (migration 019).
 *
 * The parser mirrors the database checks, so a row that passed the database
 * also passes here. It is defensive anyway: a single bad item in `checks` or
 * `extras` is dropped rather than failing the whole page, and a missing typed
 * value is `null`. The page omits a check it cannot state, rather than drawing a placeholder.
 *
 * The same parser validates extractor output before it is written (step 2 of
 * docs/appraisal-facts.md), so both directions share one definition.
 */

export const checkStatuses = ["yes", "no", "unknown"] as const;
export type CheckStatus = (typeof checkStatuses)[number];

/**
 * Pill status. "flagged" is display-only: the database and the extractor still
 * allow only yes, no, and unknown on stored `checks`. A raised legal flag uses
 * it so the page does not strike the label out as a missing feature.
 */
export type CheckPillStatus = CheckStatus | "flagged";

export type CheckPresentation = {
  /** Screen-reader prefix. The visible label follows it. */
  sr: string;
  /** True only for an absent feature. A flagged legal check is never struck through. */
  strike: boolean;
  /** False when the appraisal did not state a value. That pill is not rendered. */
  visible: boolean;
};

export function checkPresentation(status: CheckPillStatus): CheckPresentation {
  switch (status) {
    case "yes":
      return { sr: "יש: ", strike: false, visible: true };
    case "no":
      return { sr: "אין: ", strike: true, visible: true };
    case "flagged":
      return { sr: "שים לב: ", strike: false, visible: true };
    case "unknown":
      return { sr: "לא צוין: ", strike: false, visible: false };
  }
}

/** Drops checks the appraisal did not state. A missing value is omitted, not drawn as "?". */
export function shownChecks<T extends { status: CheckPillStatus }>(checks: readonly T[]): T[] {
  return checks.filter((check) => checkPresentation(check.status).visible);
}

export const occupancies = ["vacant", "occupied", "partial"] as const;
export type Occupancy = (typeof occupancies)[number];

export const aspects = ["north", "south", "east", "west"] as const;
export type Aspect = (typeof aspects)[number];

export const buildingPositions = ["front", "rear", "side"] as const;
export type BuildingPosition = (typeof buildingPositions)[number];

export const finishLevels = ["renovated", "standard", "needs_renovation", "shell"] as const;
export type FinishLevel = (typeof finishLevels)[number];

export type AppraisalCheck = {
  group: string | null;
  label: string;
  status: CheckStatus;
  page: number | null;
};

/** A legal-card row. Same shape as a stored check, plus the display-only "flagged" status. */
export type LegalCheck = Omit<AppraisalCheck, "status"> & { status: CheckPillStatus };

export type AppraisalExtra = {
  group: string | null;
  label: string;
  value: string;
  page: number | null;
};

export type AppraisalFacts = {
  property_id: string;
  appraisal_date: string | null;
  appraised_value: number | null;
  occupancy: Occupancy | null;
  floor: number | null;
  building_floors: number | null;
  building_units: number | null;
  rooms: number | null;
  registered_area_sqm: number | null;
  gross_area_sqm: number | null;
  aspects: Aspect[] | null;
  building_position: BuildingPosition | null;
  finish_level: FinishLevel | null;
  parking_spaces: number | null;
  parking_area_sqm: number | null;
  storage_area_sqm: number | null;
  year_built: number | null;
  tama38_year: number | null;
  has_elevator: boolean | null;
  has_mortgage: boolean | null;
  has_registry_notes: boolean | null;
  has_building_violations: boolean | null;
  completion_certificate_year: number | null;
  checks: AppraisalCheck[];
  extras: AppraisalExtra[];
  /** Page of each typed column in the source document, e.g. `{ floor: 6 }`. */
  field_sources: Record<string, number>;
  approved_at: string | null;
};

/** Columns read from `property_appraisal_facts_public`. */
export const APPRAISAL_COLUMNS = [
  "property_id",
  "appraisal_date",
  "appraised_value",
  "occupancy",
  "floor",
  "building_floors",
  "building_units",
  "rooms",
  "registered_area_sqm",
  "gross_area_sqm",
  "aspects",
  "building_position",
  "finish_level",
  "parking_spaces",
  "parking_area_sqm",
  "storage_area_sqm",
  "year_built",
  "tama38_year",
  "has_elevator",
  "has_mortgage",
  "has_registry_notes",
  "has_building_violations",
  "completion_certificate_year",
  "checks",
  "extras",
  "field_sources",
  "approved_at",
].join(", ");

const MAX_ITEMS = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | null {
  return typeof value === "string" && (values as readonly string[]).includes(value) ? (value as T) : null;
}

/** Postgres `numeric` arrives as a string through PostgREST. */
function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function inRange(value: unknown, min: number, max: number, integer = false): number | null {
  const parsed = toNumber(value);
  if (parsed === null || parsed < min || parsed > max) return null;
  if (integer && !Number.isInteger(parsed)) return null;
  return parsed;
}

function toBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && value.length <= max ? trimmed : null;
}

function page(value: unknown): number | null {
  return inRange(value, 1, 500, true);
}

function isoDate(value: unknown): string | null {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

const CHECK_KEYS = new Set(["group", "label", "status", "page"]);
const EXTRA_KEYS = new Set(["group", "label", "value", "page"]);

function onlyKeys(item: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(item).every((key) => allowed.has(key));
}

export function parseCheck(item: unknown): AppraisalCheck | null {
  if (!isRecord(item) || !onlyKeys(item, CHECK_KEYS)) return null;
  const label = text(item.label, 80);
  const status = oneOf(checkStatuses, item.status);
  if (!label || !status) return null;
  if (item.group !== undefined && item.group !== null && text(item.group, 40) === null) return null;
  if (item.page !== undefined && item.page !== null && page(item.page) === null) return null;
  return { group: text(item.group, 40), label, status, page: page(item.page) };
}

export function parseExtra(item: unknown): AppraisalExtra | null {
  if (!isRecord(item) || !onlyKeys(item, EXTRA_KEYS)) return null;
  const label = text(item.label, 80);
  const value = text(item.value, 400);
  if (!label || !value) return null;
  if (item.group !== undefined && item.group !== null && text(item.group, 40) === null) return null;
  if (item.page !== undefined && item.page !== null && page(item.page) === null) return null;
  return { group: text(item.group, 40), label, value, page: page(item.page) };
}

function parseList<T>(value: unknown, parse: (item: unknown) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_ITEMS).flatMap((item) => {
    const parsed = parse(item);
    return parsed ? [parsed] : [];
  });
}

function parseSources(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const sources: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value)) {
    const parsed = page(raw);
    if (/^[a-z][a-z0-9_]{0,40}$/.test(key) && parsed !== null) sources[key] = parsed;
  }
  return sources;
}

function parseAspects(value: unknown): Aspect[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 4) return null;
  const parsed = value.map((item) => oneOf(aspects, item));
  if (parsed.some((item) => item === null)) return null;
  // Fixed compass order, so "דרום ומערב" never flips to "מערב ודרום".
  return aspects.filter((aspect) => parsed.includes(aspect));
}

function parseRooms(value: unknown): number | null {
  const rooms = inRange(value, 0.5, 30);
  return rooms !== null && Number.isInteger(rooms * 2) ? rooms : null;
}

/** One row of `property_appraisal_facts_public`, or null when it has no property id. */
export function parseAppraisalFacts(row: unknown): AppraisalFacts | null {
  if (!isRecord(row)) return null;
  const propertyId = text(row.property_id, 64);
  if (!propertyId) return null;

  let floor = inRange(row.floor, -5, 120, true);
  const buildingFloors = inRange(row.building_floors, 1, 120, true);
  if (floor !== null && buildingFloors !== null && floor > buildingFloors) floor = null;

  return {
    property_id: propertyId,
    appraisal_date: isoDate(row.appraisal_date),
    appraised_value: inRange(row.appraised_value, 1, 999_999_999),
    occupancy: oneOf(occupancies, row.occupancy),
    floor,
    building_floors: buildingFloors,
    building_units: inRange(row.building_units, 1, 2000, true),
    rooms: parseRooms(row.rooms),
    registered_area_sqm: inRange(row.registered_area_sqm, 1, 100_000),
    gross_area_sqm: inRange(row.gross_area_sqm, 1, 100_000),
    aspects: parseAspects(row.aspects),
    building_position: oneOf(buildingPositions, row.building_position),
    finish_level: oneOf(finishLevels, row.finish_level),
    parking_spaces: inRange(row.parking_spaces, 0, 50, true),
    parking_area_sqm: inRange(row.parking_area_sqm, 0, 10_000),
    storage_area_sqm: inRange(row.storage_area_sqm, 0, 10_000),
    year_built: inRange(row.year_built, 1800, 2100, true),
    tama38_year: inRange(row.tama38_year, 2005, 2100, true),
    has_elevator: toBoolean(row.has_elevator),
    has_mortgage: toBoolean(row.has_mortgage),
    has_registry_notes: toBoolean(row.has_registry_notes),
    has_building_violations: toBoolean(row.has_building_violations),
    completion_certificate_year: inRange(row.completion_certificate_year, 1900, 2100, true),
    checks: parseList(row.checks, parseCheck),
    extras: parseList(row.extras, parseExtra),
    field_sources: parseSources(row.field_sources),
    approved_at: typeof row.approved_at === "string" ? row.approved_at : null,
  };
}

// ---------------------------------------------------------------------------
// Hebrew labels for the property page
// ---------------------------------------------------------------------------

export const NOT_STATED = "לא צוין";

export type OccupancyView = {
  /** Badge on the photo: "לא מאוכלס". */
  short: string;
  /** Row in the price card: "הנכס לא מאוכלס". */
  long: string;
  /** Explanation under the row. */
  detail: string;
  /** Status dot. Same scale as the auction countdown: success, destructive, warning, or unknown. */
  tone: "success" | "destructive" | "warning" | "unknown";
};

export function occupancyView(occupancy: Occupancy | null): OccupancyView {
  switch (occupancy) {
    case "vacant":
      return { short: "לא מאוכלס", long: "הנכס לא מאוכלס", detail: "אין צורך בפינוי", tone: "success" };
    case "occupied":
      return {
        short: "מאוכלס",
        long: "הנכס מאוכלס",
        detail: "ייתכן שיידרש הליך פינוי לפני המסירה",
        tone: "destructive",
      };
    case "partial":
      return {
        short: "מאוכלס חלקית",
        long: "הנכס מאוכלס חלקית",
        detail: "ייתכן שיידרש פינוי של חלק מהנכס",
        tone: "warning",
      };
    default:
      return { short: "תפוסה: לא צוין", long: "מצב התפוסה לא צוין", detail: "כדאי לבדוק בסיור בנכס", tone: "unknown" };
  }
}

const aspectLabels: Record<Aspect, string> = { north: "צפון", south: "דרום", east: "מזרח", west: "מערב" };

/** ["south", "west"] → "דרום ומערב". */
export function aspectsLabel(list: readonly Aspect[] | null): string | null {
  if (!list || list.length === 0) return null;
  const words = list.map((aspect) => aspectLabels[aspect]);
  if (words.length === 1) return words[0];
  return `${words.slice(0, -1).join(", ")} ו${words[words.length - 1]}`;
}

export const buildingPositionLabels: Record<BuildingPosition, string> = {
  front: "חזית",
  rear: "עורף",
  side: "צד",
};

export const finishLevelLabels: Record<FinishLevel, string> = {
  renovated: "משופצת",
  standard: "רמת גמר רגילה",
  needs_renovation: "דורשת שיפוץ",
  shell: "מעטפת",
};

function trimNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

/** 98.4 and 105 → "98.4 מ״ר רשום · 105 ברוטו". Either side may be missing. */
export function areaLabel(registered: number | null, gross: number | null): string | null {
  if (registered !== null && gross !== null) return `${trimNumber(registered)} מ״ר רשום · ${trimNumber(gross)} ברוטו`;
  if (registered !== null) return `${trimNumber(registered)} מ״ר רשום`;
  if (gross !== null) return `${trimNumber(gross)} מ״ר ברוטו`;
  return null;
}

/** 1 and 5 → "1 / 5"; 0 → "קרקע"; a building without a floor count shows the floor alone. */
export function floorLabel(floor: number | null, buildingFloors: number | null): string | null {
  if (floor === null) return null;
  const head = floor === 0 ? "קרקע" : String(floor);
  return buildingFloors !== null ? `${head} / ${buildingFloors}` : head;
}

/**
 * The legal card: each typed legal column as a check. A clean flag (false) is
 * the good answer and reads as a passed check ("אין משכנתאות"). A raised flag
 * (true) is "flagged" — a warning, not an absent feature. Null stays "unknown"
 * and the card omits that pill.
 */
export function legalChecks(facts: AppraisalFacts): LegalCheck[] {
  const fromFlag = (value: boolean | null, clean: string, flagged: string, unknown: string): LegalCheck => ({
    group: "legal",
    label: value === null ? unknown : value ? flagged : clean,
    status: value === null ? "unknown" : value ? "flagged" : "yes",
    page: null,
  });
  return [
    fromFlag(facts.has_mortgage, "אין משכנתאות", "רשומה משכנתא", "משכנתאות"),
    fromFlag(facts.has_registry_notes, "אין הערות רשם", "יש הערות רשם", "הערות רשם"),
    fromFlag(facts.has_building_violations, "אין חריגות בנייה", "קיימות חריגות בנייה", "חריגות בנייה"),
    facts.completion_certificate_year !== null
      ? { group: "legal", label: `תעודת גמר · ${facts.completion_certificate_year}`, status: "yes", page: null }
      : { group: "legal", label: "תעודת גמר", status: "unknown", page: null },
  ];
}

/** Checks grouped by `group` in first-seen order. Ungrouped items go under "other". */
export function groupChecks(checks: readonly AppraisalCheck[]): Array<{ group: string; items: AppraisalCheck[] }> {
  const groups = new Map<string, AppraisalCheck[]>();
  for (const check of checks) {
    const key = check.group ?? "other";
    const list = groups.get(key);
    if (list) list.push(check);
    else groups.set(key, [check]);
  }
  return [...groups].map(([group, items]) => ({ group, items }));
}

function sqm(value: number): string {
  return `${trimNumber(value)} מ״ר`;
}

/** Pills for the "הדירה" section, in display order. Missing values are skipped. */
export function apartmentPills(facts: AppraisalFacts): string[] {
  const pills: string[] = [];
  if (facts.finish_level) pills.push(finishLevelLabels[facts.finish_level]);
  const directions = aspectsLabel(facts.aspects);
  if (directions) pills.push(`כיווני אוויר: ${directions}`);
  if (facts.building_position) pills.push(`דירה ב${buildingPositionLabels[facts.building_position]} הבניין`);
  if (facts.parking_spaces !== null && facts.parking_spaces > 0) {
    const head = facts.parking_spaces === 1 ? "חניה צמודה" : `${facts.parking_spaces} חניות צמודות`;
    pills.push(facts.parking_area_sqm ? `${head} · ${sqm(facts.parking_area_sqm)}` : head);
  } else if (facts.parking_area_sqm) {
    pills.push(`חניה צמודה · ${sqm(facts.parking_area_sqm)}`);
  }
  if (facts.storage_area_sqm) pills.push(`מחסן צמוד · ${sqm(facts.storage_area_sqm)}`);
  return pills;
}

/** Pills for the "הבניין" section. The תמ״א year comes first: it matters more than the original year. */
export function buildingPills(facts: AppraisalFacts): string[] {
  const pills: string[] = [];
  if (facts.tama38_year !== null) pills.push(`תמ״א 38 · ${facts.tama38_year}`);
  if (facts.building_floors !== null && facts.building_units !== null) {
    pills.push(`${facts.building_floors} קומות · ${facts.building_units} יח״ד`);
  } else if (facts.building_floors !== null) {
    pills.push(`${facts.building_floors} קומות`);
  } else if (facts.building_units !== null) {
    pills.push(`${facts.building_units} יח״ד`);
  }
  if (facts.has_elevator === true) pills.push("מעלית");
  if (facts.has_elevator === false) pills.push("ללא מעלית");
  if (facts.year_built !== null) pills.push(`נבנה ב-${facts.year_built}`);
  return pills;
}

/** "לפי השמאות, עמ׳ 6" for a typed column with a known page, otherwise "לפי השמאות". */
export function sourceLabel(facts: Pick<AppraisalFacts, "field_sources">, column: string): string {
  const found = facts.field_sources[column];
  return found ? `לפי השמאות, עמ׳ ${found}` : "לפי השמאות";
}
