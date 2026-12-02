"use server";

import type { SiteEvent } from "@/lib/analytics";
import { getRepository } from "@/lib/data";
import {
  countAlertTargets,
  formValues,
  initialSubscribeState,
  municipalityRegionMap,
  isConfirmToken,
  isLikelyBot,
  isUuid,
  parseSubscribeInput,
  subscribeInputFromFormData,
  type LinkActionState,
  type SubscribeFormState,
} from "@/lib/validate";

/** Analytics never breaks the action it measures. */
async function recordEvent(event: SiteEvent, path: string): Promise<void> {
  try {
    await getRepository().trackEvent({ event, propertyId: null, path, referrerHost: null });
  } catch (error) {
    console.error("[receiver-properties] event failed", event, error);
  }
}

export async function subscribeAction(
  _previous: SubscribeFormState,
  formData: FormData,
): Promise<SubscribeFormState> {
  const raw = subscribeInputFromFormData(formData);
  const parsed = parseSubscribeInput(raw);
  const values = formValues(raw);
  if (!parsed.ok) {
    return { status: "error", fieldErrors: parsed.fieldErrors, values };
  }
  const success: SubscribeFormState = {
    status: "success",
    fieldErrors: {},
    email: parsed.value.email,
    areaCount: countAlertTargets(
      parsed.value.areaIds,
      parsed.value.regionIds,
      parsed.value.municipalityIds,
      municipalityRegionMap(raw.municipalityRegions),
    ),
  };
  // The hidden field was filled in: look the same as a real signup, store nothing.
  if (isLikelyBot(raw)) return success;

  try {
    const result = await getRepository().subscribeToAlerts(parsed.value);
    if (!result.ok) {
      return {
        status: "error",
        fieldErrors: { areaIds: "אחד האזורים שנבחרו אינו מוכר. רעננו את הדף ונסו שוב." },
        values,
      };
    }
    await recordEvent("alert_signup", "/alerts");
    // The same answer whether the address is new or already registered.
    return success;
  } catch (error) {
    console.error("[receiver-properties] subscribe failed", error);
    return {
      ...initialSubscribeState,
      status: "error",
      message: "לא הצלחנו לשמור את ההרשמה. נסו שוב בעוד רגע.",
      values,
    };
  }
}

/**
 * The confirmation link opens a page with a button, and the button calls this.
 * A GET alone does not confirm, because mail scanners open links on their own.
 */
export async function confirmAction(_previous: LinkActionState, formData: FormData): Promise<LinkActionState> {
  const token = formData.get("token");
  if (!isConfirmToken(token)) return { status: "invalid" };
  try {
    const confirmed = await getRepository().confirmSubscription(token);
    if (!confirmed) return { status: "invalid" };
    await recordEvent("alert_confirmed", "/alerts/confirm");
    return { status: "done" };
  } catch (error) {
    console.error("[receiver-properties] confirm failed", error);
    return { status: "error" };
  }
}

export async function unsubscribeAction(_previous: LinkActionState, formData: FormData): Promise<LinkActionState> {
  const token = formData.get("token");
  if (typeof token !== "string" || !isUuid(token)) return { status: "invalid" };
  try {
    const found = await getRepository().unsubscribeAlerts(token);
    if (!found) return { status: "invalid" };
    await recordEvent("alert_unsubscribed", "/alerts/unsubscribe");
    return { status: "done" };
  } catch (error) {
    console.error("[receiver-properties] unsubscribe failed", error);
    return { status: "error" };
  }
}
