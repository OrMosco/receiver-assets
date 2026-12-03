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

export function evidenceRefs(facts: readonly EvidenceFact[]): EvidenceRef[] {
  return facts.map((fact, index) => ({
    ref: `E${index + 1}`,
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
 * Output check for writer prose. Every bracket must be a marker for a provided fact,
 * at least one marker must be present, and every number must come from the facts.
 */
export function validateWriterText(text: string, facts: readonly EvidenceFact[]) {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 1500 || facts.length === 0) return false;
  let markers = 0;
  for (const match of trimmed.matchAll(markerGroup)) {
    markers += 1;
    for (const ref of match[1]!.split(/\s*,\s*/u)) {
      const index = Number(ref.slice(1));
      if (!Number.isInteger(index) || index < 1 || index > facts.length) return false;
    }
  }
  const prose = trimmed.replace(markerGroup, " ");
  if (!markers || /[[\]]/u.test(prose)) return false;
  const allowed = new Set(digits(facts.map(fact => fact.text).join(" ")));
  return digits(prose).every(value => allowed.has(value));
}
