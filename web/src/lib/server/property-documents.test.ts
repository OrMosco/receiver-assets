import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseIngestArgs } from "./ingest-args.ts";
import {
  createApprovedDocumentSignedUrl,
  documentStoragePath,
  handlePropertyDocumentUrl,
  ingestEmailAttachments,
  IngestError,
  isPropertyDocumentStoragePath,
  PDF_MIME,
  PROPERTY_DOCUMENTS_BUCKET,
  sha256Hex,
  SIGNED_URL_TTL_SECONDS,
  XLSX_MIME,
  type ClientError,
  type PropertyDocumentsClient,
} from "./property-documents.ts";
import { readServiceRoleConfig } from "./service-role-config.ts";

const PROPERTY_ID = "10000000-0000-4000-8000-000000000001";

type StoredRow = {
  id: string;
  property_id: string;
  storage_path: string;
  sha256: string;
  approved_for_publish: boolean;
  [key: string]: unknown;
};

function createMock(options?: {
  rows?: StoredRow[];
  insertError?: ClientError | null;
  uploadError?: ClientError | null;
  removeError?: ClientError | null;
  paths?: Record<string, string | null>;
  signError?: boolean;
  rpcError?: ClientError | null;
  /** First N sha lookups return no row, so a race can reach upload and insert. */
  missLookups?: number;
}) {
  const rows: StoredRow[] = [...(options?.rows ?? [])];
  const objects = new Set<string>(rows.map((row) => row.storage_path));
  const calls = {
    upload: [] as string[],
    remove: [] as string[],
    buckets: [] as string[],
    sign: [] as { path: string; expiresIn: number }[],
    rpc: [] as string[],
  };
  let lookups = 0;

  const client: PropertyDocumentsClient = {
    from(table) {
      if (table !== "property_documents") throw new Error(`unexpected table ${table}`);
      const filters: Record<string, string> = {};
      const query = {
        select() {
          return query;
        },
        eq(column: string, value: string) {
          filters[column] = value;
          return query;
        },
        async maybeSingle() {
          lookups += 1;
          if (options?.missLookups && lookups <= options.missLookups) {
            return { data: null, error: null };
          }
          const found = rows.find((row) =>
            Object.entries(filters).every(([key, value]) => String(row[key]) === value),
          );
          return {
            data: found ? { id: found.id, storage_path: found.storage_path } : null,
            error: null,
          };
        },
        insert(row: Record<string, unknown>) {
          return {
            select() {
              return {
                async single() {
                  if (options?.insertError) return { data: null, error: options.insertError };
                  const sha = String(row.sha256);
                  const propertyId = String(row.property_id);
                  if (rows.some((existing) => existing.property_id === propertyId && existing.sha256 === sha)) {
                    return { data: null, error: { code: "23505", message: "duplicate key" } };
                  }
                  if (rows.some((existing) => existing.storage_path === row.storage_path)) {
                    return { data: null, error: { code: "23505", message: "duplicate key" } };
                  }
                  const id = `row-${rows.length + 1}`;
                  rows.push({ ...(row as StoredRow), id });
                  return { data: { id }, error: null };
                },
              };
            },
          };
        },
      };
      return query;
    },
    async rpc(fn, args) {
      calls.rpc.push(args.p_id);
      if (fn !== "property_document_publishable_path") {
        return { data: null, error: { message: "unexpected rpc" } };
      }
      if (options?.rpcError) return { data: null, error: options.rpcError };
      const path = options?.paths?.[args.p_id];
      return { data: path === undefined ? null : path, error: null };
    },
    storage: {
      from(bucket) {
        calls.buckets.push(bucket);
        return {
          async upload(path, body) {
            calls.upload.push(path);
            if (options?.uploadError) return { error: options.uploadError };
            if (objects.has(path)) return { error: { message: "The resource already exists", statusCode: "409" } };
            objects.add(path);
            assert.ok(body.byteLength > 0);
            return { error: null };
          },
          async remove(paths) {
            calls.remove.push(...paths);
            if (options?.removeError) return { error: options.removeError };
            for (const path of paths) objects.delete(path);
            return { error: null };
          },
          async createSignedUrl(path, expiresIn) {
            calls.sign.push({ path, expiresIn });
            if (options?.signError) return { data: null, error: { message: "sign failed" } };
            return { data: { signedUrl: `https://example.test/sign?token=short&path=${encodeURIComponent(path)}` }, error: null };
          },
        };
      },
    },
  };

  return { client, rows, objects, calls };
}

function pdf(bytes: number[] = [1, 2, 3]): Uint8Array {
  return Uint8Array.from(bytes);
}

describe("ingestEmailAttachments", () => {
  it("uploads pdf and xlsx, skips a duplicate hash, and rejects other files", async () => {
    const { client, rows, calls } = createMock();
    const pdfBytes = pdf([9, 8, 7]);
    const xlsxBytes = pdf([4, 5, 6]);
    const duplicate = pdf([9, 8, 7]);
    const result = await ingestEmailAttachments(
      {
        propertyId: PROPERTY_ID.toUpperCase(),
        email: {
          from: "  Dana <dana@firm.example>  ",
          subject: "נספח שומה",
          messageId: "<msg-1@firm.example>",
          lawFirm: "לוי ושות'",
          documentDate: "2026-03-01",
          receivedAt: "2026-03-02T10:00:00.000Z",
        },
        attachments: [
          { filename: "../../secret/שומה סופית.pdf", mimeType: "application/pdf; charset=binary", bytes: pdfBytes, docType: "appraisal" },
          { filename: "areas.xlsx", mimeType: XLSX_MIME, bytes: xlsxBytes, docType: "areas_table" },
          { filename: "again.pdf", mimeType: PDF_MIME, bytes: duplicate, docType: "appraisal" },
          { filename: "notes.txt", mimeType: "text/plain", bytes: pdf([1]) },
          { filename: "photo.exe", mimeType: PDF_MIME, bytes: pdf([1, 1]) },
          { filename: "empty.pdf", mimeType: PDF_MIME, bytes: new Uint8Array() },
          { filename: "huge.pdf", mimeType: "application/octet-stream", bytes: new Uint8Array(25 * 1024 * 1024 + 1) },
          { filename: "plan.pdf", mimeType: PDF_MIME, bytes: pdf([3]), docType: "not-a-type" },
        ],
      },
      client,
    );

    assert.equal(result.inserted.length, 2);
    assert.equal(result.skippedDuplicates.length, 1);
    assert.deepEqual(
      result.rejected.map((row) => row.reason),
      ["unsupported_type", "unsupported_type", "empty", "too_large", "unsupported_doc_type"],
    );
    assert.equal(calls.upload.length, 2);
    assert.deepEqual(calls.buckets, [PROPERTY_DOCUMENTS_BUCKET, PROPERTY_DOCUMENTS_BUCKET]);

    const appraisal = result.inserted[0];
    assert.ok(appraisal);
    assert.equal(appraisal.docType, "appraisal");
    assert.equal(appraisal.sha256, sha256Hex(pdfBytes));
    assert.equal(appraisal.fileName, "שומה_סופית.pdf");
    assert.equal(appraisal.storagePath, documentStoragePath(PROPERTY_ID, appraisal.sha256, appraisal.fileName));
    assert.equal(isPropertyDocumentStoragePath(appraisal.storagePath), true);
    assert.equal(appraisal.storagePath.includes(".."), false);
    assert.equal(result.skippedDuplicates[0]?.sha256, appraisal.sha256);
    assert.equal(result.skippedDuplicates[0]?.id, appraisal.id);

    const sheet = rows.find((row) => row.doc_type === "areas_table");
    assert.equal(sheet?.mime_type, XLSX_MIME);
    assert.equal(sheet?.approved_for_publish, false);
    assert.equal("extracted_text" in (sheet ?? {}), false);
    assert.equal(sheet?.source_email_from, "Dana <dana@firm.example>");
    assert.equal(sheet?.law_firm, "לוי ושות'");
    assert.equal(sheet?.document_date, "2026-03-01");
    assert.equal(sheet?.received_at, "2026-03-02T10:00:00.000Z");
    assert.equal(sheet?.source_message_id, "<msg-1@firm.example>");
  });

  it("does not upload when the property already has the same sha256", async () => {
    const bytes = pdf([7, 7, 7]);
    const sha = sha256Hex(bytes);
    const { client, calls } = createMock({
      rows: [
        {
          id: "existing",
          property_id: PROPERTY_ID,
          storage_path: documentStoragePath(PROPERTY_ID, sha, "deed.pdf"),
          sha256: sha,
          approved_for_publish: false,
        },
      ],
    });
    const result = await ingestEmailAttachments(
      {
        propertyId: PROPERTY_ID,
        email: { from: "dana@firm.example" },
        attachments: [{ filename: "deed.pdf", mimeType: PDF_MIME, bytes }],
      },
      client,
    );
    assert.equal(result.inserted.length, 0);
    assert.equal(result.skippedDuplicates[0]?.id, "existing");
    assert.equal(calls.upload.length, 0);
    assert.equal(calls.remove.length, 0);
  });

  it("removes an object it just uploaded when the insert fails, and keeps earlier rows", async () => {
    let inserts = 0;
    const base = createMock();
    const client: PropertyDocumentsClient = {
      ...base.client,
      from(table) {
        const query = base.client.from(table);
        return {
          ...query,
          insert(row) {
            const pending = query.insert(row);
            return {
              select(columns: string) {
                const selected = pending.select(columns);
                return {
                  async single() {
                    inserts += 1;
                    if (inserts === 2) return { data: null, error: { code: "23502", message: "null" } };
                    return selected.single();
                  },
                };
              },
            };
          },
        };
      },
    };

    await assert.rejects(
      () =>
        ingestEmailAttachments(
          {
            propertyId: PROPERTY_ID,
            attachments: [
              { filename: "one.pdf", mimeType: PDF_MIME, bytes: pdf([1]) },
              { filename: "two.pdf", mimeType: PDF_MIME, bytes: pdf([2]) },
            ],
          },
          client,
        ),
      (error: unknown) => {
        assert.ok(error instanceof IngestError);
        assert.equal(error.partial.inserted.length, 1);
        assert.match(error.message, /insert failed/);
        return true;
      },
    );
    assert.deepEqual(base.calls.remove, [base.calls.upload[1]]);
    assert.equal(base.objects.has(base.calls.upload[0] ?? ""), true);
    assert.equal(base.objects.has(base.calls.upload[1] ?? ""), false);
  });

  it("skips when the row appears after upload and does not delete that object", async () => {
    const bytes = pdf([8]);
    const sha = sha256Hex(bytes);
    const existingPath = documentStoragePath(PROPERTY_ID, sha, "deed.pdf");
    const { client, calls, objects } = createMock({
      missLookups: 1,
      insertError: { code: "23505", message: "duplicate key value" },
      rows: [
        {
          id: "raced",
          property_id: PROPERTY_ID,
          storage_path: existingPath,
          sha256: sha,
          approved_for_publish: false,
        },
      ],
    });
    const result = await ingestEmailAttachments(
      {
        propertyId: PROPERTY_ID,
        attachments: [{ filename: "deed.pdf", mimeType: PDF_MIME, bytes }],
      },
      client,
    );
    assert.equal(result.skippedDuplicates[0]?.id, "raced");
    assert.equal(calls.upload.length, 1);
    assert.equal(calls.remove.length, 0);
    assert.equal(objects.has(existingPath), true);
  });

  it("does not delete the object when a duplicate insert cannot be re-read", async () => {
    const bytes = pdf([6]);
    const { client, calls, objects } = createMock({
      insertError: { code: "23505", message: "duplicate key value" },
    });
    await assert.rejects(
      () =>
        ingestEmailAttachments(
          {
            propertyId: PROPERTY_ID,
            attachments: [{ filename: "deed.pdf", mimeType: PDF_MIME, bytes }],
          },
          client,
        ),
      (error: unknown) => error instanceof IngestError && /conflicted/.test(error.message),
    );
    assert.equal(calls.upload.length, 1);
    assert.equal(calls.remove.length, 0);
    assert.equal(objects.has(calls.upload[0] ?? ""), true);
  });

  it("refuses a bad property id or a bad document date before touching storage", async () => {
    const { client, calls } = createMock();
    await assert.rejects(
      () =>
        ingestEmailAttachments(
          { propertyId: "not-a-uuid", attachments: [{ filename: "a.pdf", mimeType: PDF_MIME, bytes: pdf() }] },
          client,
        ),
      (error: unknown) => error instanceof IngestError && /uuid/.test(error.message),
    );
    await assert.rejects(
      () =>
        ingestEmailAttachments(
          {
            propertyId: PROPERTY_ID,
            email: { documentDate: "2026-02-31" },
            attachments: [{ filename: "a.pdf", mimeType: PDF_MIME, bytes: pdf() }],
          },
          client,
        ),
      (error: unknown) => error instanceof IngestError && /documentDate/.test(error.message),
    );
    assert.equal(calls.upload.length, 0);
    assert.equal(calls.buckets.length, 0);
  });
});

describe("createApprovedDocumentSignedUrl", () => {
  const now = new Date("2026-10-26T06:00:00.000Z");
  const path = documentStoragePath(PROPERTY_ID, "ab".repeat(32), "deed.pdf");

  it("signs a publishable path for 10 minutes and returns no storage path field", async () => {
    const { client, calls } = createMock({ paths: { [PROPERTY_ID]: path } });
    const signed = await createApprovedDocumentSignedUrl(PROPERTY_ID, client, now);
    assert.deepEqual(Object.keys(signed ?? {}).sort(), ["expiresAt", "url"]);
    assert.equal(signed?.expiresAt, "2026-10-26T06:10:00.000Z");
    assert.equal(calls.sign[0]?.expiresIn, SIGNED_URL_TTL_SECONDS);
    assert.equal(calls.sign[0]?.path, path);
    assert.deepEqual(calls.buckets, [PROPERTY_DOCUMENTS_BUCKET]);
    assert.match(signed?.url ?? "", /^https:\/\/example\.test\/sign\?token=/);
  });

  it("does not sign a draft, a bad path, or an id that is not a uuid", async () => {
    const hidden = createMock({ paths: { [PROPERTY_ID]: null } });
    assert.equal(await createApprovedDocumentSignedUrl(PROPERTY_ID, hidden.client, now), null);
    assert.equal(hidden.calls.sign.length, 0);

    const weird = createMock({ paths: { [PROPERTY_ID]: "../secret.pdf" } });
    assert.equal(await createApprovedDocumentSignedUrl(PROPERTY_ID, weird.client, now), null);
    assert.equal(weird.calls.sign.length, 0);

    const invalid = createMock();
    assert.equal(await createApprovedDocumentSignedUrl("nope", invalid.client, now), null);
    assert.equal(invalid.calls.rpc.length, 0);
  });

  it("fails closed when lookup or signing fails", async () => {
    const lookup = createMock({ rpcError: { message: "db down" } });
    await assert.rejects(() => createApprovedDocumentSignedUrl(PROPERTY_ID, lookup.client, now), /lookup failed/);
    assert.equal(lookup.calls.sign.length, 0);

    const signing = createMock({ paths: { [PROPERTY_ID]: path }, signError: true });
    await assert.rejects(() => createApprovedDocumentSignedUrl(PROPERTY_ID, signing.client, now), /signed url failed/);
  });
});

describe("handlePropertyDocumentUrl", () => {
  it("returns 404, a short url, or 503 without the storage path", async () => {
    const missing = await handlePropertyDocumentUrl("nope", async () => {
      throw new Error("should not sign");
    });
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await missing.json(), { error: "not_found" });

    const hidden = await handlePropertyDocumentUrl(PROPERTY_ID, async () => null);
    assert.equal(hidden.status, 404);

    const ok = await handlePropertyDocumentUrl(PROPERTY_ID, async () => ({
      url: "https://example.test/sign?token=abc",
      expiresAt: "2026-10-26T06:10:00.000Z",
    }));
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), {
      url: "https://example.test/sign?token=abc",
      expiresAt: "2026-10-26T06:10:00.000Z",
    });

    const redirect = await handlePropertyDocumentUrl(
      PROPERTY_ID,
      async () => ({ url: "https://example.test/sign?token=abc", expiresAt: "2026-10-26T06:10:00.000Z" }),
      { download: true },
    );
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.get("location"), "https://example.test/sign?token=abc");
    assert.equal(redirect.headers.get("cache-control"), "private, no-store");
    const hiddenDownload = await handlePropertyDocumentUrl(PROPERTY_ID, async () => null, { download: true });
    assert.equal(hiddenDownload.status, 404);

    const down = await handlePropertyDocumentUrl(PROPERTY_ID, async () => {
      throw new Error("service key sk_live_secret");
    });
    assert.equal(down.status, 503);
    assert.deepEqual(await down.json(), { error: "unavailable" });
  });
});

describe("readServiceRoleConfig", () => {
  it("reads the server key and refuses the anon key", () => {
    const config = readServiceRoleConfig({
      SUPABASE_URL: "https://server.example.supabase.co",
      NEXT_PUBLIC_SUPABASE_URL: "https://public.example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "service-key",
    });
    assert.equal(config.url, "https://server.example.supabase.co");
    assert.equal(config.serviceRoleKey, "service-key");

    const fromPublicUrl = readServiceRoleConfig({
      NEXT_PUBLIC_SUPABASE_URL: "https://public.example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-key",
    });
    assert.equal(fromPublicUrl.url, "https://public.example.supabase.co");

    assert.throws(
      () => readServiceRoleConfig({ NEXT_PUBLIC_SUPABASE_URL: "https://public.example.supabase.co" }),
      /SUPABASE_SERVICE_ROLE_KEY/,
    );
    assert.throws(
      () =>
        readServiceRoleConfig({
          SUPABASE_URL: "https://server.example.supabase.co",
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "same",
          SUPABASE_SERVICE_ROLE_KEY: "same",
        }),
      /anon key/,
    );
  });
});

describe("parseIngestArgs", () => {
  it("applies --doc-type and a per-file prefix", () => {
    const parsed = parseIngestArgs([
      "--file",
      "./notes.xlsx",
      "--property-id",
      PROPERTY_ID,
      "--doc-type",
      "floor_plan",
      "--file",
      "appraisal:./report.pdf",
      "--from",
      "dana@firm.example",
    ]);
    assert.equal(parsed.propertyId, PROPERTY_ID);
    assert.equal(parsed.docType, "floor_plan");
    assert.deepEqual(parsed.files, [
      { docType: "floor_plan", path: "./notes.xlsx" },
      { docType: "appraisal", path: "./report.pdf" },
    ]);
    assert.equal(parsed.email.from, "dana@firm.example");
  });

  it("rejects a missing file and an unknown flag", () => {
    assert.throws(() => parseIngestArgs(["--property-id", PROPERTY_ID]), /Missing --file/);
    assert.throws(() => parseIngestArgs(["--property-id", PROPERTY_ID, "--file"]), /Missing value/);
    assert.throws(() => parseIngestArgs(["--nope", "x"]), /Unknown argument/);
  });
});
