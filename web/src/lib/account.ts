import {
  CONSENT_VERSION,
  isAlertFrequency,
  isUuid,
  MAX_AREAS,
  type AlertFrequency,
} from "@/lib/validate";

/**
 * Website accounts (migration 024, docs/user-accounts.md). Pure helpers shared
 * by the login, account page, and favorites sync. No server or browser imports.
 */

export type ProfileInput = { fullName: string | null; phone: string | null };

export type ProfileField = "fullName" | "phone";

/** Same phone rule as profiles_phone_format: digits, spaces, hyphens, parentheses, optional +. */
const PHONE = /^\+?[0-9() -]+$/;

export function parseProfileInput(raw: {
  fullName: unknown;
  phone: unknown;
}): { ok: true; value: ProfileInput } | { ok: false; fieldErrors: Partial<Record<ProfileField, string>> } {
  const fieldErrors: Partial<Record<ProfileField, string>> = {};
  const fullName = text(raw.fullName);
  if (fullName.length > 200) fieldErrors.fullName = "השם ארוך מדי.";
  const phone = text(raw.phone);
  const digits = phone.replace(/\D/g, "");
  if (phone && (!PHONE.test(phone) || phone.length > 24 || digits.length < 7 || digits.length > 15)) {
    fieldErrors.phone = "יש להזין מספר טלפון תקין, למשל 052-0000000.";
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, value: { fullName: fullName || null, phone: phone || null } };
}

export type AccountAlertsInput = {
  areaIds: string[];
  frequency: AlertFrequency;
  consentVersion: string;
};

export type AccountAlertsField = "areaIds" | "frequency" | "consent";

export function parseAccountAlertsInput(raw: {
  areaIds: unknown;
  frequency: unknown;
  consent: unknown;
}): { ok: true; value: AccountAlertsInput } | { ok: false; fieldErrors: Partial<Record<AccountAlertsField, string>> } {
  const fieldErrors: Partial<Record<AccountAlertsField, string>> = {};
  const submitted = [...new Set((Array.isArray(raw.areaIds) ? raw.areaIds : []).map(text).filter(Boolean))];
  const areaIds = submitted.filter(isUuid);
  if (submitted.length === 0) fieldErrors.areaIds = "יש לבחור לפחות עיר אחת.";
  else if (areaIds.length !== submitted.length) fieldErrors.areaIds = "אחד האזורים שנבחרו אינו מוכר.";
  else if (areaIds.length > MAX_AREAS) fieldErrors.areaIds = `אפשר לבחור עד ${MAX_AREAS} אזורים.`;
  const frequency = text(raw.frequency) || "immediate";
  if (!isAlertFrequency(frequency)) fieldErrors.frequency = "יש לבחור תדירות: מיידי, יומי או שבועי.";
  if (text(raw.consent) !== "yes") fieldErrors.consent = "כדי לקבל התראות יש לאשר קבלת מיילים.";
  if (Object.keys(fieldErrors).length > 0 || !isAlertFrequency(frequency)) return { ok: false, fieldErrors };
  return { ok: true, value: { areaIds, frequency, consentVersion: CONSENT_VERSION } };
}

/**
 * Where to go after sign-in. Only a path on this site: "/account" or
 * "/properties/<id>". Anything else, including "//evil.example" and
 * "https://…", falls back to /account, so the login cannot redirect off-site.
 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string") return "/account";
  if (!/^\/(?!\/)[A-Za-z0-9\-/_?=&.%]*$/.test(value) || value.includes("\\") || value.length > 200) {
    return "/account";
  }
  return value;
}

/**
 * Favorites sync: what to add on the server, and the merged list for this
 * browser. Signing in never drops a favorite from either side.
 */
export function mergeFavorites(local: readonly string[], server: readonly string[]): {
  merged: string[];
  toServer: string[];
} {
  const serverSet = new Set(server);
  const merged = [...new Set([...server, ...local])].filter(isUuid);
  return { merged, toServer: merged.filter((id) => !serverSet.has(id)) };
}

/** What changed between two favorite lists, to mirror a heart click on the server. */
export function favoritesDiff(before: readonly string[], after: readonly string[]): {
  added: string[];
  removed: string[];
} {
  const beforeSet = new Set(before);
  const afterSet = new Set(after);
  return {
    added: after.filter((id) => !beforeSet.has(id) && isUuid(id)),
    removed: before.filter((id) => !afterSet.has(id) && isUuid(id)),
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
