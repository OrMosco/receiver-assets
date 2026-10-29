"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { isSourceType } from "@/lib/labels";
import { searchProperties, type PropertyMatch } from "@/lib/sources";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; message: string };

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function failure(error: { message: string } | null, fallback: string): ActionResult {
  if (error) console.error("[receiver-admin]", error.message);
  return { ok: false, message: fallback };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function updateSource(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = text(formData, "id");
  const sourceType = text(formData, "source_type");
  const publishedOn = text(formData, "published_on");
  const externalUrl = text(formData, "external_url");
  if (!isUuid(id) || !isSourceType(sourceType)) return { ok: false, message: "בקשה לא תקינה." };
  if (publishedOn && !/^\d{4}-\d{2}-\d{2}$/.test(publishedOn)) {
    return { ok: false, message: "תאריך פרסום לא תקין." };
  }
  if (externalUrl && !/^https?:\/\/\S+$/i.test(externalUrl)) {
    return { ok: false, message: "הקישור צריך להתחיל ב-http:// או https://." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_source_document", {
    p_id: id,
    p_source_type: sourceType,
    p_publication_name: text(formData, "publication_name"),
    p_published_on: publishedOn || null,
    p_page: text(formData, "page"),
    p_external_url: externalUrl,
    p_raw_text: text(formData, "raw_text"),
    p_notes: text(formData, "notes"),
  });
  if (error) {
    if (error.code === "23514") return { ok: false, message: "למודעה צריך להישאר קובץ, קישור או טקסט." };
    return failure(error, "השמירה נכשלה.");
  }
  revalidatePath(`/sources/${id}`);
  revalidatePath("/");
  return { ok: true };
}

export async function archiveSource(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = text(formData, "id");
  const reason = text(formData, "reason");
  if (!isUuid(id)) return { ok: false, message: "בקשה לא תקינה." };
  if (!reason) return { ok: false, message: "צריך לכתוב סיבה לארכוב." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_source_document", { p_id: id, p_reason: reason });
  if (error) return failure(error, "הארכוב נכשל.");
  revalidatePath("/");
  redirect("/");
}

export async function findProperties(query: string): Promise<PropertyMatch[]> {
  return searchProperties(query);
}

export async function linkProperty(sourceId: string, propertyId: string, adText: string): Promise<ActionResult> {
  await requireAdmin();
  if (!isUuid(sourceId) || !isUuid(propertyId)) return { ok: false, message: "בקשה לא תקינה." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("link_property_source", {
    p_property_id: propertyId,
    p_source_document_id: sourceId,
    p_ad_text: adText.trim() || null,
  });
  if (error) return failure(error, "הקישור נכשל.");
  revalidatePath(`/sources/${sourceId}`);
  revalidatePath("/");
  return { ok: true };
}

export async function unlinkProperty(sourceId: string, linkId: string): Promise<ActionResult> {
  await requireAdmin();
  if (!isUuid(sourceId) || !isUuid(linkId)) return { ok: false, message: "בקשה לא תקינה." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("unlink_property_source", { p_link_id: linkId });
  if (error) return failure(error, "ביטול הקישור נכשל.");
  revalidatePath(`/sources/${sourceId}`);
  revalidatePath("/");
  return { ok: true };
}
