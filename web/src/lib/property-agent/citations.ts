import { sourceHref } from "@/lib/site-chat/findings";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import type { EvidenceRef } from "@/lib/property-agent/chat-types";
import { normalizeNumber } from "@/lib/property-agent/reply";

/** Short tag shown for a cited fact, e.g. "שמאות · עמ׳ 2". */
export function chipLabel(source: string) {
  if (/שמאות|שומה/u.test(source)) {
    const page = source.match(/עמ(?:[׳']|וד)\s*(\d+)/u);
    return page ? `שמאות · עמ׳ ${page[1]}` : "שמאות";
  }
  if (/מודע/u.test(source)) return "מודעת הכינוס";
  if (/מדריך/u.test(source)) return "מדריך כונס";
  return "נתונים ציבוריים";
}

/** Coarse source name, safe to show the writer (no page numbers). */
export function sourceKind(source: string) {
  return chipLabel(source).split(" · ")[0]!;
}

export function evidenceRefs(facts: readonly EvidenceFact[], propertyIds: readonly string[] = []): EvidenceRef[] {
  return facts.map((fact, index) => ({
    ref: `E${index + 1}`,
    href: sourceHref(fact, propertyIds),
    chip: chipLabel(fact.source),
    id: fact.id,
    text: fact.text,
    source: fact.source,
    kind: fact.kind,
    tool: fact.tool,
  }));
}

const markerGroup = /\[(E\d+(?:\s*,\s*E\d+)*)\]/gu;

export function stripMarkers(text: string) {
  return text.replace(markerGroup, "").replace(/[ \t]+([.,!?;:])/gu, "$1").replace(/[ \t]{2,}/gu, " ").trim();
}

export type CitedPart = { type: "text"; text: string } | { type: "cite"; refs: string[] };

/** Split prose into text and citation groups. A trailing, still-streaming marker is hidden. */
export function splitCited(text: string): CitedPart[] {
  const visible = text.replace(/\[[^\]]*$/u, "");
  const parts: CitedPart[] = [];
  let last = 0;
  for (const match of visible.matchAll(markerGroup)) {
    const refs = match[1]!.split(/\s*,\s*/u);
    const before = visible.slice(last, match.index).replace(/[ \t]+$/u, "");
    if (before.trim()) parts.push({ type: "text", text: before });
    const previous = parts.at(-1);
    if (previous?.type === "cite") previous.refs.push(...refs);
    else parts.push({ type: "cite", refs });
    last = match.index + match[0].length;
  }
  const tail = visible.slice(last);
  if (tail) parts.push({ type: "text", text: tail });
  return parts;
}

function digits(text: string) {
  return (text.replace(/[,،]/gu, "").match(/\d+(?:\.\d+)?/gu) ?? []).map(normalizeNumber);
}

/**
 * Output check for writer prose. Markers must refer to provided sections,
 * there must be no stray brackets, and every number must appear in the context.
 * Markers are optional (identity and meta answers may have none).
 */
export function validateWriterText(text: string, sources: readonly { text: string }[], requireMarker = false) {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 1500 || sources.length === 0) return false;
  let markers = 0;
  for (const match of trimmed.matchAll(markerGroup)) {
    markers += 1;
    for (const ref of match[1]!.split(/\s*,\s*/u)) {
      const index = Number(ref.slice(1));
      if (!Number.isInteger(index) || index < 1 || index > sources.length) return false;
    }
  }
  const prose = trimmed.replace(markerGroup, " ");
  if (/[[\]]/u.test(prose)) return false;
  if (requireMarker && markers === 0) return false;
  const allowed = new Set(digits(sources.map(item => item.text).join(" ")));
  return digits(prose).every(value => allowed.has(value));
}
