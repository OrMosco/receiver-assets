import { isRegionId } from "@/lib/regions/geo";
import { isPropertyType, type PropertyType } from "@/lib/types";

/**
 * Alert signup (migrations 020 and 027). The form asks for an email, at least
 * one city, region, or municipality, and consent. Name, property type, and
 * price range are optional. There is no phone field: alerts go by email only.
 */

/** Version of the consent text in the form. Stored with the signup; bump it when the text changes. */
export const CONSENT_VERSION = "alerts-v1";

/** Shown next to the checkbox. The stored version above names this exact text. */
export const CONSENT_TEXT =
  "אני מסכים/ה לקבל מכונס נדל״ן מיילים על נכסים חדשים באזורים שבחרתי. אפשר להסיר את ההרשמה בקישור שבכל מייל.";

/** How often the subscriber hears about new listings (migration 022). */
export const alertFrequencies = ["immediate", "daily", "weekly"] as const;
export type AlertFrequency = (typeof alertFrequencies)[number];

export const alertFrequencyLabels: Record<AlertFrequency, { label: string; hint: string }> = {
  immediate: { label: "מיידי", hint: "מייל כשמתפרסם נכס חדש" },
  daily: { label: "יומי", hint: "מייל אחד ביום עם כל החדשים" },
  weekly: { label: "שבועי", hint: "מייל אחד בשבוע עם כל החדשים" },
};

export function isAlertFrequency(value: unknown): value is AlertFrequency {
  return typeof value === "string" && (alertFrequencies as readonly string[]).includes(value);
}

/** Same limit as subscribe_to_alerts. */
export const MAX_AREAS = 30;

/** Hidden field. People leave it empty; simple bots fill it in. */
export const HONEYPOT_FIELD = "website";

export type SubscribeField =
  | "name"
  | "email"
  | "areaIds"
  | "regionIds"
  | "municipalityIds"
  | "propertyType"
  | "minPrice"
  | "maxPrice"
  | "frequency"
  | "consent";

export type SubscribeInput = {
  name: string | null;
  email: string;
  areaIds: string[];
  regionIds: string[];
  municipalityIds: string[];
  propertyType: PropertyType | null;
  minPrice: number | null;
  maxPrice: number | null;
  frequency: AlertFrequency;
  consentVersion: string;
};

/** What the person typed, sent back so a failed submit does not clear the form. */
export type SubscribeFormValues = {
  name: string;
  email: string;
  areaIds: string[];
  propertyType: string;
  minPrice: string;
  maxPrice: string;
  frequency: string;
  consent: boolean;
};

export type SubscribeFormState = {
  status: "idle" | "success" | "error";
  fieldErrors: Partial<Record<SubscribeField, string>>;
  values?: SubscribeFormValues;
  message?: string;
  email?: string;
  areaCount?: number;
};

export const initialSubscribeState: SubscribeFormState = {
  status: "idle",
  fieldErrors: {},
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRICE_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export type RawSubscribeInput = {
  name: unknown;
  email: unknown;
  areaIds: unknown;
  regionIds: unknown;
  municipalityIds: unknown;
  /** `municipalityId:regionId` pairs, used to count a narrowed region once. */
  municipalityRegions: unknown;
  propertyType: unknown;
  minPrice: unknown;
  maxPrice: unknown;
  frequency: unknown;
  consent: unknown;
  honeypot: unknown;
};

export function subscribeInputFromFormData(formData: FormData): RawSubscribeInput {
  return {
    name: formData.get("name"),
    email: formData.get("email"),
    areaIds: formData.getAll("areaIds"),
    regionIds: formData.getAll("regionIds"),
    municipalityIds: formData.getAll("municipalityIds"),
    municipalityRegions: formData.getAll("municipalityRegions"),
    propertyType: formData.get("propertyType"),
    minPrice: formData.get("minPrice"),
    maxPrice: formData.get("maxPrice"),
    frequency: formData.get("frequency"),
    consent: formData.get("consent"),
    honeypot: formData.get(HONEYPOT_FIELD),
  };
}

/**
 * Same cap as subscribe_to_alerts: each city, each municipality, and each
 * region that has no selected municipality. A municipality narrows its region
 * instead of adding a second target.
 */
export function countAlertTargets(
  areaIds: readonly string[],
  regionIds: readonly string[],
  municipalityIds: readonly string[],
  municipalityRegions: Readonly<Record<string, string>> = {},
): number {
  const narrowed = new Set<string>();
  for (const id of municipalityIds) {
    const regionId = municipalityRegions[id];
    if (regionId && regionIds.includes(regionId)) narrowed.add(regionId);
  }
  const wholeRegions = regionIds.filter((id) => !narrowed.has(id));
  return areaIds.length + municipalityIds.length + wholeRegions.length;
}

export function municipalityRegionMap(value: unknown): Record<string, string> {
  const map: Record<string, string> = {};
  const source = Array.isArray(value) ? value : [];
  for (const item of source) {
    if (typeof item !== "string") continue;
    const separator = item.indexOf(":");
    if (separator <= 0) continue;
    const municipalityId = item.slice(0, separator);
    const regionId = item.slice(separator + 1);
    if (!isUuid(municipalityId) || !isRegionId(regionId)) continue;
    map[municipalityId] = regionId;
  }
  return map;
}

export function formValues(raw: RawSubscribeInput): SubscribeFormValues {
  return {
    name: text(raw.name).slice(0, 200),
    email: text(raw.email).slice(0, 320),
    areaIds: uniqueStrings(raw.areaIds).slice(0, 100),
    propertyType: text(raw.propertyType),
    minPrice: text(raw.minPrice).slice(0, 20),
    maxPrice: text(raw.maxPrice).slice(0, 20),
    frequency: text(raw.frequency).slice(0, 20),
    consent: text(raw.consent) === "yes",
  };
}

/** True when the hidden field was filled in. The caller answers "success" and stores nothing. */
export function isLikelyBot(raw: Pick<RawSubscribeInput, "honeypot">): boolean {
  return text(raw.honeypot).length > 0;
}

export function parseSubscribeInput(
  raw: RawSubscribeInput,
): { ok: true; value: SubscribeInput } | { ok: false; fieldErrors: SubscribeFormState["fieldErrors"] } {
  const fieldErrors: SubscribeFormState["fieldErrors"] = {};

  const name = text(raw.name);
  if (name.length > 200) fieldErrors.name = "השם ארוך מדי.";

  const email = text(raw.email).toLowerCase();
  if (!email || !EMAIL_PATTERN.test(email) || email.length > 320) {
    fieldErrors.email = "יש להזין כתובת אימייל תקינה.";
  }

  const submittedAreas = uniqueStrings(raw.areaIds);
  const areaIds = submittedAreas.filter((id) => isUuid(id));
  const submittedRegions = uniqueStrings(raw.regionIds);
  const regionIds = submittedRegions.filter((id) => isRegionId(id));
  const submittedMunicipalities = uniqueStrings(raw.municipalityIds);
  const municipalityIds = submittedMunicipalities.filter((id) => isUuid(id));
  if (areaIds.length !== submittedAreas.length) {
    fieldErrors.areaIds = "אחד האזורים שנבחרו אינו מוכר.";
  }
  if (regionIds.length !== submittedRegions.length) {
    fieldErrors.regionIds = "אחד האזורים שנבחרו אינו מוכר.";
  }
  if (municipalityIds.length !== submittedMunicipalities.length) {
    fieldErrors.municipalityIds = "אחת הרשויות שנבחרו אינה מוכרת.";
  }
  const targets = countAlertTargets(areaIds, regionIds, municipalityIds, municipalityRegionMap(raw.municipalityRegions));
  if (!fieldErrors.areaIds && !fieldErrors.regionIds && !fieldErrors.municipalityIds) {
    if (targets === 0) {
      fieldErrors.areaIds = "יש לבחור לפחות עיר, אזור או רשות.";
    } else if (targets > MAX_AREAS) {
      fieldErrors.areaIds = `אפשר לבחור עד ${MAX_AREAS} יעדים.`;
    }
  }

  const propertyTypeRaw = text(raw.propertyType);
  let propertyType: PropertyType | null = null;
  if (propertyTypeRaw) {
    if (!isPropertyType(propertyTypeRaw)) {
      fieldErrors.propertyType = "סוג הנכס אינו מוכר.";
    } else {
      propertyType = propertyTypeRaw;
    }
  }

  const minPrice = parsePrice(raw.minPrice);
  const maxPrice = parsePrice(raw.maxPrice);
  if (!minPrice.ok) fieldErrors.minPrice = "יש להזין מחיר חיובי בשקלים.";
  if (!maxPrice.ok) fieldErrors.maxPrice = "יש להזין מחיר חיובי בשקלים.";
  if (
    minPrice.ok &&
    maxPrice.ok &&
    minPrice.value !== null &&
    maxPrice.value !== null &&
    minPrice.value > maxPrice.value
  ) {
    fieldErrors.maxPrice = "המחיר המקסימלי נמוך מהמחיר המינימלי.";
  }

  // No choice means immediate, the default in the form and in the database.
  const frequencyRaw = text(raw.frequency) || "immediate";
  let frequency: AlertFrequency = "immediate";
  if (!isAlertFrequency(frequencyRaw)) {
    fieldErrors.frequency = "יש לבחור תדירות: מיידי, יומי או שבועי.";
  } else {
    frequency = frequencyRaw;
  }

  const consent = text(raw.consent);
  if (consent !== "yes") {
    fieldErrors.consent = "כדי לקבל התראות יש לאשר קבלת מיילים.";
  }

  if (Object.keys(fieldErrors).length > 0 || !minPrice.ok || !maxPrice.ok) {
    return { ok: false, fieldErrors };
  }

  return {
    ok: true,
    value: {
      name: name || null,
      email,
      areaIds,
      regionIds,
      municipalityIds,
      propertyType,
      minPrice: minPrice.value,
      maxPrice: maxPrice.value,
      frequency,
      consentVersion: CONSENT_VERSION,
    },
  };
}

/** State of the confirm and unsubscribe buttons. */
export type LinkActionState = { status: "idle" | "done" | "invalid" | "error" };

export const initialLinkState: LinkActionState = { status: "idle" };

/** Confirmation tokens from issue_subscriber_confirmation: 64 hex characters. */
export function isConfirmToken(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function uniqueStrings(value: unknown): string[] {
  const source = Array.isArray(value) ? value : [];
  const seen = new Set<string>();
  for (const item of source) {
    const trimmed = text(item);
    if (trimmed) seen.add(trimmed);
  }
  return [...seen];
}

function parsePrice(value: unknown): { ok: true; value: number | null } | { ok: false } {
  const raw = text(value).replace(/,/g, "").replace(/₪/g, "").trim();
  if (!raw) return { ok: true, value: null };
  if (!PRICE_PATTERN.test(raw)) return { ok: false };
  const number = Number(raw);
  if (!Number.isFinite(number) || number < 0) return { ok: false };
  return { ok: true, value: number };
}
