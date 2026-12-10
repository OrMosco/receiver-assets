import { createServiceRoleClient } from "@/lib/server/service-role-client";
import { readServiceRoleConfig } from "@/lib/server/service-role-config";
import type { DocumentExcerpt } from "@/lib/property-agent/context";

const maxExcerptChars = 2_500;
const maxDocuments = 4;

/**
 * Optional approved document text for the current property only.
 * Uses the service role when it is configured; otherwise returns nothing.
 * Never logs secrets or document content.
 */
export async function loadDocumentExcerpts(propertyId: string): Promise<DocumentExcerpt[]> {
  let client;
  try {
    const config = readServiceRoleConfig(process.env);
    client = createServiceRoleClient(config.url, config.serviceRoleKey);
  } catch {
    return [];
  }
  try {
    const { data, error } = await client
      .from("property_documents")
      .select("id, doc_type, extracted_text")
      .eq("property_id", propertyId)
      .eq("approved_for_publish", true)
      .not("extracted_text", "is", null)
      .limit(maxDocuments);
    if (error || !data) {
      console.info("[property-agent] document excerpts unavailable", { reason: "query" });
      return [];
    }
    return data.flatMap((row) => {
      const text = typeof row.extracted_text === "string" ? row.extracted_text.trim() : "";
      const id = typeof row.id === "string" ? row.id : "";
      const docType = typeof row.doc_type === "string" ? row.doc_type : "other";
      if (!id || !text) return [];
      return [{ id, docType, text: text.slice(0, maxExcerptChars) }];
    });
  } catch {
    console.info("[property-agent] document excerpts unavailable", { reason: "error" });
    return [];
  }
}
