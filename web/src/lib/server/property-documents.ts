import { createHash } from "node:crypto";
import { isUuid } from "@/lib/validate";

/**
 * Ingest and signed-URL helpers for private property documents.
 *
 * The outreach email agent calls `ingestEmailAttachments` with a service-role
 * Supabase client. Do not pass the anon key. The service key must not be a
 * NEXT_PUBLIC_ variable and must not be imported into a client component.
 *
 *   await ingestEmailAttachments({
 *     propertyId,
 *     email: { from, subject, messageId, lawFirm, documentDate },
 *     attachments: [{ filename, mimeType, bytes, docType }],
 *   }, serviceRoleClient);
 *
 * Bytes are uploaded to the private `property-documents` bucket at
 * `properties/<property_id>/<sha256>-<file>`. SHA-256 is unique per property;
 * a duplicate is skipped and not uploaded again. Rows are inserted with
 * `approved_for_publish = false`. Migration 012's AFTER INSERT trigger writes
 * `audit_log` (action `insert`). This function does not write `audit_log`
 * itself: service_role has no insert grant on that table.
 *
 * PDF and xlsx only, up to 25 MiB. Other files are listed in `rejected` and
 * the rest of the batch continues. An infrastructure failure throws
 * `IngestError` and keeps whatever was already inserted.
 *
 * Public file access is `createApprovedDocumentSignedUrl`, which calls
 * `property_document_publishable_path` and signs for 10 minutes. A missing,
 * unapproved, or hidden document returns null. The route maps that to 404.
 */

export const PROPERTY_DOCUMENTS_BUCKET = "property-documents";
export const SIGNED_URL_TTL_SECONDS = 10 * 60;
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;
export const PDF_MIME = "application/pdf";
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const DOCUMENT_TYPES = [
  "appraisal",
  "registry_extract",
  "floor_plan",
  "rights_calc",
  "areas_table",
  "other",
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export type IngestEmailMeta = {
  from?: string | null;
  subject?: string | null;
  messageId?: string | null;
  lawFirm?: string | null;
  documentDate?: string | null;
  receivedAt?: string | null;
};

export type IngestAttachment = {
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
  docType?: string | null;
};

export type IngestEmailAttachmentsInput = {
  propertyId: string;
  email?: IngestEmailMeta | null;
  attachments: readonly IngestAttachment[];
};

export type IngestedDocument = {
  id: string;
  fileName: string;
  storagePath: string;
  sha256: string;
  docType: DocumentType;
};

export type SkippedDuplicate = {
  id: string;
  fileName: string;
  storagePath: string;
  sha256: string;
};

export type RejectedAttachment = {
  fileName: string;
  reason: "unsupported_type" | "empty" | "too_large" | "unsupported_doc_type";
};

export type IngestEmailAttachmentsResult = {
  inserted: IngestedDocument[];
  skippedDuplicates: SkippedDuplicate[];
  rejected: RejectedAttachment[];
};

export class IngestError extends Error {
  readonly partial: IngestEmailAttachmentsResult;

  constructor(message: string, partial: IngestEmailAttachmentsResult) {
    super(message);
    this.name = "IngestError";
    this.partial = partial;
  }
}

export type ClientError = { message: string; code?: string; statusCode?: string | number };

type DocumentQuery = {
  select(columns: string): DocumentQuery;
  eq(column: string, value: string): DocumentQuery;
  maybeSingle(): Promise<{
    data: { id: string; storage_path: string } | null;
    error: ClientError | null;
  }>;
  insert(row: Record<string, unknown>): {
    select(columns: string): {
      single(): Promise<{ data: { id: string } | null; error: ClientError | null }>;
    };
  };
};

export type PropertyDocumentsClient = {
  from(table: "property_documents"): DocumentQuery;
  rpc(
    fn: "property_document_publishable_path",
    args: { p_id: string },
  ): Promise<{ data: string | null; error: ClientError | null }>;
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        body: Uint8Array,
        options: { contentType: string; upsert: boolean },
      ): Promise<{ error: ClientError | null }>;
      remove(paths: string[]): Promise<{ error: ClientError | null }>;
      createSignedUrl(
        path: string,
        expiresIn: number,
      ): Promise<{ data: { signedUrl: string } | null; error: ClientError | null }>;
    };
  };
};

const STORAGE_PATH =
  /^properties\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[^/]+$/;

const EXTENSION_MIME = {
  pdf: PDF_MIME,
  xlsx: XLSX_MIME,
} as const;

type AllowedExtension = keyof typeof EXTENSION_MIME;

export function isDocumentType(value: string): value is DocumentType {
  return (DOCUMENT_TYPES as readonly string[]).includes(value);
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function isPropertyDocumentStoragePath(path: string): boolean {
  return STORAGE_PATH.test(path) && !path.includes("..") && !/\s/.test(path);
}

export function resolveAllowedDocument(
  filename: string,
  mimeType: string,
): { mimeType: (typeof EXTENSION_MIME)[AllowedExtension]; extension: AllowedExtension } | null {
  const base = filename.split(/[/\\]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  const extension = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
  const mime = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  const extKind: AllowedExtension | "other" | "none" =
    extension === "pdf" || extension === "xlsx" ? extension : extension ? "other" : "none";
  const mimeKind: AllowedExtension | "loose" | "other" =
    mime === PDF_MIME
      ? "pdf"
      : mime === XLSX_MIME
        ? "xlsx"
        : mime === "" || mime === "application/octet-stream"
          ? "loose"
          : "other";
  if (extKind === "other" || mimeKind === "other") return null;
  if (extKind === "none" && (mimeKind === "pdf" || mimeKind === "xlsx")) {
    return { mimeType: EXTENSION_MIME[mimeKind], extension: mimeKind };
  }
  if ((extKind === "pdf" || extKind === "xlsx") && (mimeKind === "loose" || mimeKind === extKind)) {
    return { mimeType: EXTENSION_MIME[extKind], extension: extKind };
  }
  return null;
}

export function sanitizeFileName(filename: string, extension: AllowedExtension): string {
  const base = filename.split(/[/\\]/).pop() ?? "";
  const withoutControls = base.replace(/[\u0000-\u001f\u007f]/g, "");
  const collapsed = withoutControls.replace(/\.\.+/g, ".");
  const cleaned = collapsed.replace(/[^\p{L}\p{N}._-]+/gu, "_").replace(/^[._]+|[._]+$/g, "");
  const stem = cleaned.replace(new RegExp(`\\.${extension}$`, "i"), "").slice(0, 80);
  return `${stem.length > 0 ? stem : "document"}.${extension}`;
}

export function documentStoragePath(propertyId: string, sha256: string, fileName: string): string {
  return `properties/${propertyId}/${sha256}-${fileName}`;
}

export function toPropertyDocumentsClient(client: object): PropertyDocumentsClient {
  return client as PropertyDocumentsClient;
}

export function emptyIngestResult(): IngestEmailAttachmentsResult {
  return { inserted: [], skippedDuplicates: [], rejected: [] };
}

export async function ingestEmailAttachments(
  input: IngestEmailAttachmentsInput,
  client: PropertyDocumentsClient,
): Promise<IngestEmailAttachmentsResult> {
  const result = emptyIngestResult();
  const propertyId = normalizePropertyId(input.propertyId, result);
  const email = normalizeEmail(input.email, result);

  for (const attachment of input.attachments) {
    const fileName = attachment.filename?.trim() || "document";
    const allowed = resolveAllowedDocument(fileName, attachment.mimeType ?? "");
    if (!allowed) {
      result.rejected.push({ fileName, reason: "unsupported_type" });
      continue;
    }
    if (!(attachment.bytes instanceof Uint8Array)) {
      throw new IngestError("attachment bytes must be a Uint8Array", result);
    }
    if (attachment.bytes.byteLength === 0) {
      result.rejected.push({ fileName, reason: "empty" });
      continue;
    }
    if (attachment.bytes.byteLength > MAX_DOCUMENT_BYTES) {
      result.rejected.push({ fileName, reason: "too_large" });
      continue;
    }
    const requestedType = attachment.docType?.trim() || "other";
    if (!isDocumentType(requestedType)) {
      result.rejected.push({ fileName, reason: "unsupported_doc_type" });
      continue;
    }

    const payload = new Uint8Array(attachment.bytes);
    const sha256 = sha256Hex(payload);
    const safeName = sanitizeFileName(fileName, allowed.extension);
    const storagePath = documentStoragePath(propertyId, sha256, safeName);
    if (!isPropertyDocumentStoragePath(storagePath)) {
      throw new IngestError(`refusing to store ${safeName}`, result);
    }

    const existing = await findBySha256(client, propertyId, sha256, result);
    if (existing) {
      result.skippedDuplicates.push({
        id: existing.id,
        fileName: safeName,
        storagePath: existing.storage_path,
        sha256,
      });
      continue;
    }

    const uploaded = await uploadNewObject(client, storagePath, payload, allowed.mimeType, result);
    const inserted = await insertDocument(client, {
      propertyId,
      docType: requestedType,
      fileName: safeName,
      storagePath,
      mimeType: allowed.mimeType,
      sizeBytes: payload.byteLength,
      sha256,
      email,
      uploadedByUs: uploaded,
      result,
    });
    if (inserted.kind === "duplicate") {
      result.skippedDuplicates.push({
        id: inserted.id,
        fileName: safeName,
        storagePath: inserted.storagePath,
        sha256,
      });
      continue;
    }
    result.inserted.push({
      id: inserted.id,
      fileName: safeName,
      storagePath,
      sha256,
      docType: requestedType,
    });
  }

  return result;
}

export async function createApprovedDocumentSignedUrl(
  documentId: string,
  client: PropertyDocumentsClient,
  now: Date = new Date(),
): Promise<{ url: string; expiresAt: string } | null> {
  if (!isUuid(documentId)) return null;
  const lookup = await client.rpc("property_document_publishable_path", { p_id: documentId });
  if (lookup.error) {
    throw new Error("publishable path lookup failed");
  }
  if (typeof lookup.data !== "string" || !isPropertyDocumentStoragePath(lookup.data)) return null;

  const signed = await client.storage
    .from(PROPERTY_DOCUMENTS_BUCKET)
    .createSignedUrl(lookup.data, SIGNED_URL_TTL_SECONDS);
  if (signed.error || !signed.data?.signedUrl) {
    throw new Error("signed url failed");
  }
  return {
    url: signed.data.signedUrl,
    expiresAt: new Date(now.getTime() + SIGNED_URL_TTL_SECONDS * 1000).toISOString(),
  };
}

/**
 * JSON `{ url, expiresAt }` by default. With `download`, a 302 to the signed
 * URL, so a plain link on the page opens the file (the chip on /properties/[id]).
 */
export async function handlePropertyDocumentUrl(
  id: string,
  sign: (documentId: string) => Promise<{ url: string; expiresAt: string } | null>,
  options: { download?: boolean } = {},
): Promise<Response> {
  const headers = { "cache-control": "private, no-store" };
  try {
    const signed = isUuid(id) ? await sign(id) : null;
    if (!signed) return Response.json({ error: "not_found" }, { status: 404, headers });
    if (options.download) {
      return new Response(null, { status: 302, headers: { ...headers, location: signed.url } });
    }
    return Response.json({ url: signed.url, expiresAt: signed.expiresAt }, { status: 200, headers });
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}

function normalizePropertyId(propertyId: string, partial: IngestEmailAttachmentsResult): string {
  const trimmed = propertyId.trim();
  if (!isUuid(trimmed)) throw new IngestError("propertyId must be a uuid", partial);
  return trimmed.toLowerCase();
}

function normalizeEmail(
  email: IngestEmailMeta | null | undefined,
  partial: IngestEmailAttachmentsResult,
): {
  from: string | null;
  subject: string | null;
  messageId: string | null;
  lawFirm: string | null;
  documentDate: string | null;
  receivedAt: string | null;
} {
  return {
    from: optionalText(email?.from, 320, "email.from", partial),
    subject: optionalText(email?.subject, 998, "email.subject", partial),
    messageId: optionalText(email?.messageId, 998, "email.messageId", partial),
    lawFirm: optionalText(email?.lawFirm, 200, "email.lawFirm", partial),
    documentDate: optionalDate(email?.documentDate, partial),
    receivedAt: optionalTimestamp(email?.receivedAt, partial),
  };
}

function optionalText(
  value: string | null | undefined,
  max: number,
  field: string,
  partial: IngestEmailAttachmentsResult,
): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) throw new IngestError(`${field} is too long`, partial);
  return trimmed;
}

function optionalDate(value: string | null | undefined, partial: IngestEmailAttachmentsResult): string | null {
  if (value == null || value.trim() === "") return null;
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) throw new IngestError("documentDate must be YYYY-MM-DD", partial);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) {
    throw new IngestError("documentDate is not a real calendar date", partial);
  }
  return trimmed;
}

function optionalTimestamp(value: string | null | undefined, partial: IngestEmailAttachmentsResult): string | null {
  if (value == null || value.trim() === "") return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new IngestError("receivedAt is not a timestamp", partial);
  return parsed.toISOString();
}

async function findBySha256(
  client: PropertyDocumentsClient,
  propertyId: string,
  sha256: string,
  partial: IngestEmailAttachmentsResult,
): Promise<{ id: string; storage_path: string } | null> {
  const { data, error } = await client
    .from("property_documents")
    .select("id, storage_path")
    .eq("property_id", propertyId)
    .eq("sha256", sha256)
    .maybeSingle();
  if (error) throw new IngestError("document lookup failed", partial);
  return data;
}

async function uploadNewObject(
  client: PropertyDocumentsClient,
  storagePath: string,
  payload: Uint8Array,
  mimeType: string,
  partial: IngestEmailAttachmentsResult,
): Promise<boolean> {
  const uploaded = await client.storage.from(PROPERTY_DOCUMENTS_BUCKET).upload(storagePath, payload, {
    contentType: mimeType,
    upsert: false,
  });
  if (!uploaded.error) return true;
  if (isAlreadyStored(uploaded.error)) return false;
  throw new IngestError("upload failed", partial);
}

async function insertDocument(
  client: PropertyDocumentsClient,
  input: {
    propertyId: string;
    docType: DocumentType;
    fileName: string;
    storagePath: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    email: ReturnType<typeof normalizeEmail>;
    uploadedByUs: boolean;
    result: IngestEmailAttachmentsResult;
  },
): Promise<{ kind: "inserted"; id: string } | { kind: "duplicate"; id: string; storagePath: string }> {
  const row: Record<string, unknown> = {
    property_id: input.propertyId,
    doc_type: input.docType,
    file_name: input.fileName,
    storage_path: input.storagePath,
    mime_type: input.mimeType,
    size_bytes: input.sizeBytes,
    sha256: input.sha256,
    source_email_from: input.email.from,
    source_email_subject: input.email.subject,
    source_message_id: input.email.messageId,
    law_firm: input.email.lawFirm,
    document_date: input.email.documentDate,
    approved_for_publish: false,
  };
  if (input.email.receivedAt) row.received_at = input.email.receivedAt;

  const inserted = await client.from("property_documents").insert(row).select("id").single();
  if (!inserted.error && inserted.data?.id) return { kind: "inserted", id: inserted.data.id };
  if (inserted.error && isDuplicate(inserted.error)) {
    const existing = await findBySha256(client, input.propertyId, input.sha256, input.result);
    if (existing) return { kind: "duplicate", id: existing.id, storagePath: existing.storage_path };
    // Same path or hash is already claimed. Do not remove the object; it may belong to that row.
    throw new IngestError("insert conflicted with an existing document", input.result);
  }
  if (input.uploadedByUs) {
    const removed = await client.storage.from(PROPERTY_DOCUMENTS_BUCKET).remove([input.storagePath]);
    if (removed.error) throw new IngestError("insert failed and the uploaded object could not be removed", input.result);
  }
  throw new IngestError("insert failed", input.result);
}

function isDuplicate(error: ClientError): boolean {
  return error.code === "23505" || /duplicate key/i.test(error.message);
}

function isAlreadyStored(error: ClientError): boolean {
  const status = String(error.statusCode ?? "");
  return status === "409" || /already exists|duplicate/i.test(error.message);
}
