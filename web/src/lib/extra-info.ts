import { formatDate } from "@/lib/format";
import {
  isPresentDetailValue,
  propertyDetailTypes,
  type PropertyDetailType,
} from "@/lib/property-details";

/** Kinds a generic section may declare. Files and the timeline are separate slots. */
export const extraInfoKinds = ["facts", "note", "summary"] as const;
export type ExtraInfoKind = (typeof extraInfoKinds)[number];

export type ParsedFactItem = {
  label: string;
  value: string | number;
  type: PropertyDetailType;
  sourceLabel: string | null;
};

export type ParsedNoteItem = { text: string };

export type ParsedSummaryItem = { text: string; sourceLabel: string | null };

export type ParsedFileItem = {
  title: string;
  href: string;
  fileType: string | null;
  dateLabel: string | null;
  dateTime: string | null;
};

export type ParsedTimelineItem = {
  dateTime: string | null;
  label: string | null;
  text: string;
};

type ParsedSectionBase = {
  id: string;
  title: string;
  sourceLabel: string | null;
};

export type ParsedSection =
  | (ParsedSectionBase & { kind: "facts"; items: ParsedFactItem[] })
  | (ParsedSectionBase & { kind: "note"; items: ParsedNoteItem[] })
  | (ParsedSectionBase & { kind: "summary"; items: ParsedSummaryItem[] });

/**
 * Content that survived parsing. `null` from `parseExtraInfo` when nothing
 * should be rendered. Files and the timeline stay out of `sections`.
 */
export type ParsedExtraInfo = {
  updatedAt: string | null;
  updatedAtLabel: string | null;
  sections: ParsedSection[];
  files: ParsedFileItem[];
  timeline: ParsedTimelineItem[];
};

export type ExtraInfoBlock =
  | { type: "updatedAt"; dateTime: string | null; label: string }
  | { type: "section"; section: ParsedSection }
  | { type: "files"; items: ParsedFileItem[] }
  | { type: "timeline"; items: ParsedTimelineItem[] };

const KIND_SET = new Set<string>(extraInfoKinds);
const FACT_TYPE_SET = new Set<string>(propertyDetailTypes);
const SHEET_FILE = /xlsx|xls|csv|sheet/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function presentValue(value: unknown): string | number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  return isPresentDetailValue(value) ? value : null;
}

/** `שמאות, עמ׳ 4` from `{ doc, page }`, or a plain string. Blank sources become null. */
export function extraSourceLabel(source: unknown): string | null {
  const plain = text(source);
  if (plain) return plain;
  if (!isRecord(source)) return null;
  const doc = text(source.doc);
  if (!doc) return null;
  const page = source.page;
  if (typeof page === "number" && Number.isFinite(page)) return `${doc}, עמ׳ ${page}`;
  const pageText = text(page);
  if (pageText) return `${doc}, עמ׳ ${pageText}`;
  return doc;
}

function factType(value: unknown): PropertyDetailType {
  if (typeof value === "string" && FACT_TYPE_SET.has(value)) return value as PropertyDetailType;
  return "text";
}

function formatMaybeDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return formatDate(value);
}

function safeHref(value: string): string | null {
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    return null;
  }
  return null;
}

function parseFactItem(item: unknown): ParsedFactItem | null {
  if (!isRecord(item)) return null;
  const label = text(item.label);
  const value = presentValue(item.value);
  if (!label || value === null) return null;
  return {
    label,
    value,
    type: factType(item.type),
    sourceLabel: extraSourceLabel(item.source),
  };
}

function parseNoteItem(item: unknown): ParsedNoteItem | null {
  if (typeof item === "string") {
    const note = text(item);
    return note ? { text: note } : null;
  }
  if (!isRecord(item)) return null;
  const note = text(item.text);
  return note ? { text: note } : null;
}

function parseSummaryItem(item: unknown, sectionSource: string | null): ParsedSummaryItem | null {
  if (typeof item === "string") {
    const summary = text(item);
    return summary ? { text: summary, sourceLabel: sectionSource } : null;
  }
  if (!isRecord(item)) return null;
  const summary = text(item.text);
  if (!summary) return null;
  return { text: summary, sourceLabel: extraSourceLabel(item.source) ?? sectionSource };
}

function parseFileItem(item: unknown): ParsedFileItem | null {
  if (!isRecord(item)) return null;
  const title = text(item.title);
  const href = text(item.href);
  if (!title || !href) return null;
  const safe = safeHref(href);
  if (!safe) return null;
  const fileType = text(item.fileType) ?? text(item.type);
  const dateRaw = text(item.date);
  return {
    title,
    href: safe,
    fileType,
    dateTime: dateRaw,
    dateLabel: dateRaw ? formatMaybeDate(dateRaw) : null,
  };
}

function parseTimelineItem(item: unknown): ParsedTimelineItem | null {
  if (!isRecord(item)) return null;
  const body = text(item.text);
  if (!body) return null;
  const dateRaw = text(item.date) ?? text(item.dateTime);
  const label = text(item.label) ?? (dateRaw ? formatMaybeDate(dateRaw) : null);
  return { dateTime: dateRaw, label, text: body };
}

function uniqueId(raw: string, used: Set<string>): string {
  let id = raw;
  let suffix = 2;
  while (used.has(id)) {
    id = `${raw}-${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

function parseSection(section: unknown, index: number, usedIds: Set<string>): ParsedSection | null {
  if (!isRecord(section)) return null;
  const title = text(section.title);
  if (!title) return null;
  const id = uniqueId(text(section.id) ?? `section-${index}`, usedIds);
  const sourceLabel = extraSourceLabel(section.source);
  const items = Array.isArray(section.items) ? section.items : [];
  const kind = typeof section.kind === "string" && KIND_SET.has(section.kind) ? (section.kind as ExtraInfoKind) : null;
  const base = { id, title, sourceLabel };

  if (kind === "note") {
    const notes = items.flatMap((item) => {
      const parsed = parseNoteItem(item);
      return parsed ? [parsed] : [];
    });
    return notes.length > 0 ? { ...base, kind: "note", items: notes } : null;
  }

  if (kind === "summary") {
    const lines = items.flatMap((item) => {
      const parsed = parseSummaryItem(item, sourceLabel);
      return parsed ? [parsed] : [];
    });
    return lines.length > 0 ? { ...base, kind: "summary", items: lines } : null;
  }

  const facts = items.flatMap((item) => {
    const parsed = parseFactItem(item);
    return parsed ? [parsed] : [];
  });
  if (facts.length === 0) return null;
  return { ...base, kind: "facts", items: facts };
}

function parseList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function parseExtraInfoBody(value: unknown): ParsedExtraInfo | null {
  if (!isRecord(value)) return null;
  const usedIds = new Set<string>();
  const sections = parseList(value.sections).flatMap((section, index) => {
    const parsed = parseSection(section, index, usedIds);
    return parsed ? [parsed] : [];
  });
  const files = parseList(value.files).flatMap((item) => {
    const parsed = parseFileItem(item);
    return parsed ? [parsed] : [];
  });
  const timeline = parseList(value.timeline).flatMap((item) => {
    const parsed = parseTimelineItem(item);
    return parsed ? [parsed] : [];
  });
  if (sections.length === 0 && files.length === 0 && timeline.length === 0) return null;

  const updatedAt = text(value.updatedAt);
  return {
    updatedAt,
    updatedAtLabel: updatedAt ? formatMaybeDate(updatedAt) : null,
    sections,
    files,
    timeline,
  };
}

/**
 * Fixed order under the existing property cards: last-updated line, generic
 * sections, downloadable files, then the timeline. Empty slots are omitted.
 */
export function extraInfoBlocks(info: ParsedExtraInfo): ExtraInfoBlock[] {
  const blocks: ExtraInfoBlock[] = [];
  if (info.updatedAtLabel) {
    blocks.push({ type: "updatedAt", dateTime: info.updatedAt, label: info.updatedAtLabel });
  }
  for (const section of info.sections) blocks.push({ type: "section", section });
  if (info.files.length > 0) blocks.push({ type: "files", items: info.files });
  if (info.timeline.length > 0) blocks.push({ type: "timeline", items: info.timeline });
  return blocks;
}

/**
 * Accepts the outreach JSON, drops empty sections and items, and returns null
 * when nothing remains. Unknown section kinds become facts when their items
 * have a label and a value; otherwise they are skipped. Never throws.
 */
export function parseExtraInfo(value: unknown): ParsedExtraInfo | null {
  try {
    return parseExtraInfoBody(value);
  } catch {
    return null;
  }
}

export function fileGlyphKind(fileType: string | null, href: string): "pdf" | "sheet" | "file" {
  const probe = `${fileType ?? ""} ${href}`;
  if (/pdf/i.test(probe)) return "pdf";
  if (SHEET_FILE.test(probe)) return "sheet";
  return "file";
}
