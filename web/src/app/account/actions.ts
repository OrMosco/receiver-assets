"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseAccountAlertsInput, parseProfileInput } from "@/lib/account";
import { createSessionClient, type SessionClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/validate";

/**
 * Account actions (migration 024). Each one runs as the signed-in user, so the
 * database's row policies and functions decide what may change; these only
 * shape the input and the answer.
 */

export type AccountFormState = {
  status: "idle" | "saved" | "error";
  fieldErrors: Record<string, string>;
  message?: string;
  /** The submitted alert choices, so a failed submit does not clear the form. */
  values?: { areaIds: string[]; frequency: string; consent: boolean };
};

async function signedIn(): Promise<SessionClient> {
  const supabase = await createSessionClient();
  if (!supabase) redirect("/login");
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/account");
  return supabase;
}

const failed: AccountFormState = {
  status: "error",
  fieldErrors: {},
  message: "השמירה לא הצליחה. נסו שוב בעוד רגע.",
};

export async function saveProfileAction(_previous: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const parsed = parseProfileInput({ fullName: formData.get("fullName"), phone: formData.get("phone") });
  if (!parsed.ok) return { status: "error", fieldErrors: parsed.fieldErrors };
  const supabase = await signedIn();
  const { error } = await supabase.rpc("save_my_profile", {
    p_full_name: parsed.value.fullName,
    p_phone: parsed.value.phone,
  });
  if (error) {
    console.error("[receiver-properties] save_my_profile", error.message);
    return error.code === "22023" ? { status: "error", fieldErrors: { phone: "הטלפון אינו תקין." } } : failed;
  }
  revalidatePath("/account");
  return { status: "saved", fieldErrors: {} };
}

export async function saveAlertsAction(_previous: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const parsed = parseAccountAlertsInput({
    areaIds: formData.getAll("areaIds"),
    frequency: formData.get("frequency"),
    consent: formData.get("consent"),
  });
  const values = {
    areaIds: formData.getAll("areaIds").filter((id): id is string => typeof id === "string").slice(0, 100),
    frequency: String(formData.get("frequency") ?? "").slice(0, 20),
    consent: formData.get("consent") === "yes",
  };
  if (!parsed.ok) return { status: "error", fieldErrors: parsed.fieldErrors, values };
  const supabase = await signedIn();
  const { error } = await supabase.rpc("save_my_alerts", {
    p_area_ids: parsed.value.areaIds,
    p_frequency: parsed.value.frequency,
    p_consent_version: parsed.value.consentVersion,
  });
  if (error) {
    console.error("[receiver-properties] save_my_alerts", error.message);
    if (error.code === "22023") return { status: "error", fieldErrors: { areaIds: "אחד האזורים אינו מוכר." }, values };
    return { ...failed, values };
  }
  revalidatePath("/account");
  return { status: "saved", fieldErrors: {} };
}

export async function stopAlertsAction(): Promise<void> {
  const supabase = await signedIn();
  const { error } = await supabase.rpc("stop_my_alerts");
  if (error) console.error("[receiver-properties] stop_my_alerts", error.message);
  revalidatePath("/account");
}

export async function unfollowAction(formData: FormData): Promise<void> {
  const propertyId = formData.get("propertyId");
  if (typeof propertyId !== "string" || !isUuid(propertyId)) return;
  const supabase = await signedIn();
  const { error } = await supabase.from("property_follows").delete().eq("property_id", propertyId);
  if (error) console.error("[receiver-properties] unfollow", error.message);
  revalidatePath("/account");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSessionClient();
  if (supabase) await supabase.auth.signOut();
  redirect("/");
}
