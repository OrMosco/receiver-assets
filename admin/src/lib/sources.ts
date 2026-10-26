import "server-only";

import { requireAdmin } from "@/lib/auth";
import { isImageMime } from "@/lib/files";
import { isSourceType, type SourceType } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";

export const BUCKET = "ad-sources";
const SIGNED_URL_SECONDS = 60 * 10;

export type SourceDocument = {
  id: string;
  source_type: SourceType;
  publication_name: string | null;
  published_on: string | null;
  page: string | null;
  storage_path: string | null;
  external_url: string | null;
  sha256: string | null;
  mime_type: string | null;
  byte_size: number | null;
  raw_text: string | null;
  notes: string | null;
  created_at: string;
  is_archived: boolean;
  archived_at: string | null;
  archive_reason: string | null;
  linked_properties: number;
};

export type SourceListItem = SourceDocument & { thumbnail_url: string | null };

export type SourceLink = {
  link_id: string;
  property_id: string;
  address: string;
  city: string;
  property_type: string;
  status: string;
  law_firm: string;
  auction_at: string | null;
  ad_text: string | null;
  linked_at: string;
};

export type PropertyMatch = {
  id: string;
  address: string;
  city: string;
  property_type: string;
  status: string;
  law_firm: string;
  auction_at: string | null;
  gush: number | null;
  helka: number | null;
  is_archived: boolean;
};

export type SourceFilters = {
  query: string;
  type: SourceType | null;
  view: "open" | "unlinked" | "archived";
};

export function parseFilters(params: Record<string, string | string[] | undefined>): SourceFilters {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const view = first(params.view);
  const type = first(params.type);
  return {
    query: first(params.q).trim().slice(0, 100),
    type: isSourceType(type) ? type : null,
    view: view === "unlinked" || view === "archived" ? view : "open",
  };
}

export async function listSources(filters: SourceFilters): Promise<SourceListItem[]> {
  await requireAdmin();
  const supabase = await createClient();

  let request = supabase
    .from("admin_source_documents")
    .select("*")
    .eq("is_archived", filters.view === "archived")
    .order("created_at", { ascending: false })
    .limit(200);
  if (filters.type) request = request.eq("source_type", filters.type);
  if (filters.view === "unlinked") request = request.eq("linked_properties", 0);
  if (filters.query) {
    const like = `%${filters.query.replace(/[%_,()]/g, " ")}%`;
    request = request.or(
      `publication_name.ilike.${like},raw_text.ilike.${like},notes.ilike.${like},page.ilike.${like}`,
    );
  }

  const { data, error } = await request;
  if (error) throw new Error(`listing sources failed: ${error.message}`);
  const rows = (data ?? []) as SourceDocument[];

  const imagePaths = rows
    .filter((row) => row.storage_path && isImageMime(row.mime_type))
    .map((row) => row.storage_path as string);
  const signed = new Map<string, string>();
  if (imagePaths.length > 0) {
    const { data: urls } = await supabase.storage.from(BUCKET).createSignedUrls(imagePaths, SIGNED_URL_SECONDS);
    for (const item of urls ?? []) {
      if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
    }
  }

  return rows.map((row) => ({
    ...row,
    thumbnail_url: row.storage_path ? (signed.get(row.storage_path) ?? null) : null,
  }));
}

export async function getSource(id: string): Promise<{
  source: SourceDocument;
  fileUrl: string | null;
  links: SourceLink[];
} | null> {
  await requireAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();

  const { data, error } = await supabase.from("admin_source_documents").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`reading source failed: ${error.message}`);
  if (!data) return null;
  const source = data as SourceDocument;

  let fileUrl: string | null = null;
  if (source.storage_path) {
    const { data: signed } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(source.storage_path, SIGNED_URL_SECONDS);
    fileUrl = signed?.signedUrl ?? null;
  }

  const { data: links, error: linkError } = await supabase.rpc("admin_source_links", {
    p_source_document_id: id,
  });
  if (linkError) throw new Error(`reading links failed: ${linkError.message}`);

  return { source, fileUrl, links: (links ?? []) as SourceLink[] };
}

export async function searchProperties(query: string): Promise<PropertyMatch[]> {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_search_properties", {
    p_query: query.trim().slice(0, 100) || null,
    p_limit: 15,
  });
  if (error) throw new Error(`property search failed: ${error.message}`);
  return (data ?? []) as PropertyMatch[];
}
