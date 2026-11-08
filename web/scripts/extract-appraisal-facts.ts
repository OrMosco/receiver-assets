import Anthropic from "@anthropic-ai/sdk";
import { pathToFileURL } from "node:url";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  APPRAISAL_OUTPUT_SCHEMA,
  EXTRACTION_SYSTEM_PROMPT,
  EXTRACTION_USER_PROMPT,
  EXTRACTOR_MODEL,
  EXTRACTOR_VERSION,
  isExtractable,
  toFactsInsert,
  type ExtractableDocument,
} from "@/lib/appraisal-extraction";
import { PROPERTY_DOCUMENTS_BUCKET } from "@/lib/server/property-documents";
import { createServiceRoleClient } from "@/lib/server/service-role-client";
import { readServiceRoleConfig } from "@/lib/server/service-role-config";

/**
 * Extracts appraisal facts with one model and publishes them (docs/appraisal-facts.md).
 *
 *   npm run extract-appraisals                       # every appraisal/tender not yet extracted at EXTRACTOR_VERSION
 *   npm run extract-appraisals -- --document-id <uuid>
 *   npm run extract-appraisals -- --property-id <uuid> --limit 5
 *   npm run extract-appraisals -- --dry-run          # call the model, print the row, write nothing
 *
 * Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY, and
 * ANTHROPIC_API_KEY on the machine that runs it. Never in a NEXT_PUBLIC_ variable.
 */

type Args = {
  documentId: string | null;
  propertyId: string | null;
  limit: number;
  dryRun: boolean;
  force: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { documentId: null, propertyId: null, limit: 10, dryRun: false, force: false };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag === "--dry-run") args.dryRun = true;
    else if (flag === "--force") args.force = true;
    else if (flag === "--document-id" || flag === "--property-id") {
      if (!value || !UUID.test(value)) throw new Error(`${flag} needs a uuid`);
      if (flag === "--document-id") args.documentId = value;
      else args.propertyId = value;
      index += 1;
    } else if (flag === "--limit") {
      const limit = Number(value);
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error("--limit needs a number from 1 to 200");
      args.limit = limit;
      index += 1;
    } else {
      throw new Error(`unknown argument ${flag}`);
    }
  }
  return args;
}

type DocumentRow = ExtractableDocument & { file_name: string; storage_path: string };

async function listDocuments(supabase: SupabaseClient, args: Args): Promise<DocumentRow[]> {
  let query = supabase
    .from("property_documents")
    .select("id, property_id, doc_type, file_name, storage_path, mime_type, size_bytes")
    .in("doc_type", ["appraisal", "tender"])
    .order("received_at", { ascending: true });
  if (args.documentId) query = query.eq("id", args.documentId);
  if (args.propertyId) query = query.eq("property_id", args.propertyId);
  const { data, error } = await query;
  if (error) throw new Error(`property_documents: ${error.message}`);
  const documents = (data ?? []) as DocumentRow[];

  let done = new Set<string>();
  if (!args.force && documents.length > 0) {
    const { data: existing, error: existingError } = await supabase
      .from("property_appraisal_facts")
      .select("source_document_id")
      .eq("extractor_version", EXTRACTOR_VERSION)
      .in(
        "source_document_id",
        documents.map((doc) => doc.id),
      );
    if (existingError) throw new Error(`property_appraisal_facts: ${existingError.message}`);
    done = new Set((existing ?? []).map((row) => String(row.source_document_id)));
  }
  return documents.filter((doc) => isExtractable(doc) && !done.has(doc.id)).slice(0, args.limit);
}

async function downloadBase64(supabase: SupabaseClient, storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage.from(PROPERTY_DOCUMENTS_BUCKET).download(storagePath);
  if (error || !data) throw new Error(`download ${storagePath}: ${error?.message ?? "no data"}`);
  return Buffer.from(await data.arrayBuffer()).toString("base64");
}

function documentBlock(mimeType: string, data: string): Anthropic.Beta.BetaContentBlockParam {
  if (mimeType === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
  }
  return {
    type: "image",
    source: { type: "base64", media_type: mimeType as "image/jpeg" | "image/png" | "image/webp", data },
  };
}

type Extraction = { output: unknown; model: string; inputTokens: number; outputTokens: number };

async function extract(anthropic: Anthropic, doc: DocumentRow, data: string): Promise<Extraction> {
  // Server-side fallback: if a safety classifier declines, the API re-runs the
  // request on Anthropic's recommended model inside the same call.
  const stream = anthropic.beta.messages.stream({
    model: EXTRACTOR_MODEL,
    max_tokens: 32000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort: "high",
      format: { type: "json_schema", schema: APPRAISAL_OUTPUT_SCHEMA as unknown as Record<string, unknown> },
    },
    system: EXTRACTION_SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [documentBlock(doc.mime_type, data), { type: "text", text: EXTRACTION_USER_PROMPT }],
      },
    ],
  });
  const message = await stream.finalMessage();

  if (message.stop_reason === "refusal") {
    throw new Error(`model declined (${message.stop_details?.category ?? "no category"})`);
  }
  if (message.stop_reason === "max_tokens") {
    throw new Error("output was cut off at max_tokens");
  }
  const text = message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  let output: unknown;
  try {
    output = JSON.parse(text);
  } catch {
    throw new Error("model output is not valid JSON");
  }
  return {
    output,
    model: message.model,
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  };
}

type Outcome =
  | { document_id: string; property_id: string; status: "published"; facts_id: string }
  | { document_id: string; property_id: string; status: "dry_run"; row: unknown }
  | { document_id: string; property_id: string; status: "failed"; error: string };

async function processDocument(
  supabase: SupabaseClient,
  anthropic: Anthropic,
  doc: DocumentRow,
  dryRun: boolean,
): Promise<Outcome & { tokens?: { input: number; output: number }; dropped?: unknown }> {
  const base = { document_id: doc.id, property_id: doc.property_id };
  try {
    const data = await downloadBase64(supabase, doc.storage_path);
    const extraction = await extract(anthropic, doc, data);
    const tokens = { input: extraction.inputTokens, output: extraction.outputTokens };
    const converted = toFactsInsert(extraction.output, doc.property_id, doc.id);
    if (!converted.ok) return { ...base, status: "failed", error: converted.reason, tokens };
    // Record the model that actually answered (a fallback may have served the request).
    const row = { ...converted.row, extractor: extraction.model };
    if (dryRun) return { ...base, status: "dry_run", row, tokens, dropped: converted.dropped };

    const { data: inserted, error: insertError } = await supabase
      .from("property_appraisal_facts")
      .insert(row)
      .select("id")
      .single();
    if (insertError || !inserted) {
      return { ...base, status: "failed", error: `insert: ${insertError?.message ?? "no row"}`, tokens };
    }
    const { error: publishError } = await supabase.rpc("publish_property_appraisal_facts", { p_id: inserted.id });
    if (publishError) {
      return { ...base, status: "failed", error: `publish: ${publishError.message}`, tokens };
    }
    return { ...base, status: "published", facts_id: String(inserted.id), tokens, dropped: converted.dropped };
  } catch (error) {
    const message =
      error instanceof Anthropic.APIError
        ? `Anthropic API ${error.status ?? ""}: ${error.message}`
        : error instanceof Error
          ? error.message
          : String(error);
    return { ...base, status: "failed", error: message };
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const { url, serviceRoleKey } = readServiceRoleConfig(process.env);
  const supabase = createServiceRoleClient(url, serviceRoleKey);
  const anthropic = new Anthropic();

  const documents = await listDocuments(supabase, args);
  const outcomes = [];
  for (const doc of documents) {
    outcomes.push(await processDocument(supabase, anthropic, doc, args.dryRun));
  }
  process.stdout.write(
    `${JSON.stringify({ model: EXTRACTOR_MODEL, version: EXTRACTOR_VERSION, documents: outcomes.length, outcomes }, null, 2)}\n`,
  );
  if (outcomes.some((outcome) => outcome.status === "failed")) process.exitCode = 1;
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

if (isDirectRun()) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : "extraction failed"}\n`);
    process.exitCode = 1;
  });
}
