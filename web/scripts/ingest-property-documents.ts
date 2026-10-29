import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseIngestArgs } from "@/lib/server/ingest-args";
import {
  IngestError,
  ingestEmailAttachments,
  toPropertyDocumentsClient,
  type IngestAttachment,
} from "@/lib/server/property-documents";
import { createServiceRoleClient } from "@/lib/server/service-role-client";
import { readServiceRoleConfig } from "@/lib/server/service-role-config";

/**
 * Manual ingest. The outreach email agent should call `ingestEmailAttachments`
 * with the same service-role client instead of shelling out.
 *
 *   npm run ingest-documents -- --property-id <uuid> --file ./deed.pdf
 */
async function main(): Promise<void> {
  const args = parseIngestArgs(process.argv.slice(2));
  const attachments: IngestAttachment[] = [];
  for (const file of args.files) {
    const bytes = new Uint8Array(await readFile(file.path));
    const filename = path.basename(file.path);
    attachments.push({
      filename,
      mimeType: mimeForFilename(filename),
      bytes,
      docType: file.docType,
    });
  }

  const { url, serviceRoleKey } = readServiceRoleConfig(process.env);
  const supabase = toPropertyDocumentsClient(createServiceRoleClient(url, serviceRoleKey));
  const result = await ingestEmailAttachments(
    {
      propertyId: args.propertyId,
      email: args.email,
      attachments,
    },
    supabase,
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (result.rejected.length > 0) process.exitCode = 1;
}

function mimeForFilename(filename: string): string {
  const extension = filename.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return "application/pdf";
  if (extension === "xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return "application/octet-stream";
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

if (isDirectRun()) {
  main().catch((error: unknown) => {
    if (error instanceof IngestError) {
      process.stderr.write(`${error.message}\n${JSON.stringify(error.partial, null, 2)}\n`);
    } else if (error instanceof Error) {
      process.stderr.write(`${error.message}\n`);
    } else {
      process.stderr.write("ingest failed\n");
    }
    process.exitCode = 1;
  });
}
