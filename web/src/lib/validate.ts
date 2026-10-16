import { isPropertyType, type PropertyType } from "@/lib/types";

export type SubscribeField =
  | "name"
  | "email"
  | "phone"
  | "areaIds"
  | "propertyType"
  | "minPrice"
  | "maxPrice";

export type SubscribeInput = {
  name: string;
  email: string;
  phone: string;
  areaIds: string[];
  propertyType: PropertyType | null;
  minPrice: number | null;
  maxPrice: number | null;
};

export type SubscribeFormState = {
  status: "idle" | "success" | "error";
  fieldErrors: Partial<Record<SubscribeField, string>>;
  message?: string;
  name?: string;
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

export function subscribeInputFromFormData(formData: FormData) {
  return {
    name: formData.get("name"),
    email: formData.get("email"),
    phone: formData.get("phone"),
    areaIds: formData.getAll("areaIds"),
    propertyType: formData.get("propertyType"),
    minPrice: formData.get("minPrice"),
    maxPrice: formData.get("maxPrice"),
  };
}

export function parseSubscribeInput(raw: {
  name: unknown;
  email: unknown;
  phone: unknown;
  areaIds: unknown;
  propertyType: unknown;
  minPrice: unknown;
  maxPrice: unknown;
}): { ok: true; value: SubscribeInput } | { ok: false; fieldErrors: SubscribeFormState["fieldErrors"] } {
  const fieldErrors: SubscribeFormState["fieldErrors"] = {};

  const name = text(raw.name);
  if (!name) fieldErrors.name = "יש להזין שם.";
  else if (name.length > 200) fieldErrors.name = "השם ארוך מדי.";

  const email = text(raw.email);
  if (!email || !EMAIL_PATTERN.test(email) || email.length > 320) {
    fieldErrors.email = "יש להזין כתובת אימייל תקינה.";
  }

  const phone = text(raw.phone);
  const phoneDigits = phone.replace(/[\s-]/g, "");
  if (!phone || !/^0\d{8,9}$/.test(phoneDigits)) {
    fieldErrors.phone = "יש להזין מספר טלפון ישראלי, למשל 052-0000000.";
  }

  const areaIds = uniqueStrings(raw.areaIds).filter((id) => isUuid(id));
  const submittedAreas = uniqueStrings(raw.areaIds);
  if (submittedAreas.length === 0) {
    fieldErrors.areaIds = "יש לבחור לפחות אזור אחד.";
  } else if (areaIds.length !== submittedAreas.length) {
    fieldErrors.areaIds = "אחד האזורים שנבחרו אינו מוכר.";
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

  if (Object.keys(fieldErrors).length > 0 || !minPrice.ok || !maxPrice.ok) {
    return { ok: false, fieldErrors };
  }

  return {
    ok: true,
    value: {
      name,
      email,
      phone,
      areaIds,
      propertyType,
      minPrice: minPrice.value,
      maxPrice: maxPrice.value,
    },
  };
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
