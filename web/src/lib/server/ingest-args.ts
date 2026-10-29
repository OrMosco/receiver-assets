import { isDocumentType, type DocumentType } from "@/lib/server/property-documents";

export type IngestCliArgs = {
  propertyId: string;
  docType: DocumentType;
  files: { docType: DocumentType; path: string }[];
  email: {
    from?: string;
    subject?: string;
    messageId?: string;
    lawFirm?: string;
    documentDate?: string;
    receivedAt?: string;
  };
};

const FLAGS = new Set([
  "--property-id",
  "--doc-type",
  "--file",
  "--from",
  "--subject",
  "--message-id",
  "--law-firm",
  "--document-date",
  "--received-at",
]);

export const INGEST_CLI_USAGE = `Usage:
  npm run ingest-documents -- --property-id <uuid> --file <path> [--file <path>]
  npm run ingest-documents -- --property-id <uuid> --file appraisal:./report.pdf

Environment (server only, never NEXT_PUBLIC_ for the key):
  SUPABASE_URL or NEXT_PUBLIC_SUPABASE_URL
  SUPABASE_SERVICE_ROLE_KEY

Optional:
  --from --subject --message-id --law-firm
  --document-date YYYY-MM-DD --received-at <iso> --doc-type <type>

A --file value may be <docType>:<path> when the prefix is a document type.
Otherwise --doc-type applies, and it defaults to other.
PDF and xlsx only. The outreach email agent should call ingestEmailAttachments instead.`;

export function parseIngestArgs(argv: string[]): IngestCliArgs {
  const options = new Map<string, string[]>();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg) continue;
    if (arg === "--help" || arg === "-h") throw new Error(INGEST_CLI_USAGE);
    if (!arg.startsWith("--")) throw new Error(`Unknown argument ${arg}\n${INGEST_CLI_USAGE}`);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Missing value for ${arg}\n${INGEST_CLI_USAGE}`);
    }
    index += 1;
    const list = options.get(arg) ?? [];
    list.push(value);
    options.set(arg, list);
  }

  for (const key of options.keys()) {
    if (!FLAGS.has(key)) throw new Error(`Unknown argument ${key}\n${INGEST_CLI_USAGE}`);
  }

  const propertyId = single(options, "--property-id") ?? "";
  const docType = parseDocType(single(options, "--doc-type") ?? "other");
  const files = (options.get("--file") ?? []).map((value) => parseFile(value, docType));
  if (!propertyId) throw new Error(`Missing --property-id\n${INGEST_CLI_USAGE}`);
  if (files.length === 0) throw new Error(`Missing --file\n${INGEST_CLI_USAGE}`);

  return {
    propertyId,
    docType,
    files,
    email: {
      from: single(options, "--from"),
      subject: single(options, "--subject"),
      messageId: single(options, "--message-id"),
      lawFirm: single(options, "--law-firm"),
      documentDate: single(options, "--document-date"),
      receivedAt: single(options, "--received-at"),
    },
  };
}

function single(options: Map<string, string[]>, key: string): string | undefined {
  const values = options.get(key);
  if (!values || values.length === 0) return undefined;
  if (values.length > 1) throw new Error(`${key} was given more than once\n${INGEST_CLI_USAGE}`);
  return values[0];
}

function parseDocType(value: string): DocumentType {
  if (!isDocumentType(value)) throw new Error(`Unknown doc type ${value}\n${INGEST_CLI_USAGE}`);
  return value;
}

function parseFile(value: string, fallback: DocumentType): { docType: DocumentType; path: string } {
  const splitAt = value.indexOf(":");
  if (splitAt > 0) {
    const prefix = value.slice(0, splitAt);
    const path = value.slice(splitAt + 1);
    if (isDocumentType(prefix) && path) return { docType: prefix, path };
  }
  return { docType: fallback, path: value };
}
