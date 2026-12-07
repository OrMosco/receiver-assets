import type { EvidenceFact } from "@/lib/property-agent/evidence";

export const findingTypes = ["price", "fact", "legal", "planning", "risk", "missing"] as const;
export type FindingType = (typeof findingTypes)[number];
export type FindingLine = { type: FindingType; text: string };

export const findingFormat = `For factual answers, use 2 to 6 short findings when supported by the evidence. Start each line with "- " followed by one of these types: ${findingTypes.join(", ")}. Follow the type immediately with "::" (no space, e.g. "- fact:: ..."), then the Hebrew sentence, and its evidence markers. End with one short closing paragraph, without a heading or opening formula. Greetings, thanks, identity and a clarifying question use ordinary prose. Never invent types, URLs or numbers. Use square brackets only for evidence markers. Every bullet line must carry a type; do not open with an untyped bullet.`;

const bullet = /^\s*[-*•]\s+(?:([a-z]+)\s*::\s*)?(.*)$/u;
const tagged = /^\s*[-*•]\s+[a-z]+\s*::/u;

export function parseFindings(text: string, streaming = false) {
  const lines = text.replace(/\r\n/gu, "\n").split("\n");
  const pending = streaming ? lines.pop() || null : null;
  const findings: FindingLine[] = [];
  const summary: string[] = [];
  // Existing untyped bullet lists are ordinary prose. Once the writer uses
  // tagged findings, an untyped bullet in that list is a generic fact.
  // Models sometimes open with an untyped lead bullet; the list starts at the
  // first bullet of a run that contains a tagged line.
  let inList = false;
  for (const [i, line] of lines.entries()) {
    if (!inList && bullet.test(line) && runHasTag(lines, i)) inList = true;
    const match = inList && line.match(bullet);
    if (match) {
      const [, tag, body] = match;
      const type = findingTypes.find(value => value === tag) ?? "fact";
      if (body.trim()) findings.push({ type, text: body.trim() });
    } else {
      if (line.trim()) inList = false;
      summary.push(line);
    }
  }
  return { findings, summary: summary.join("\n").trim(), pending };
}

function runHasTag(lines: string[], start: number) {
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (!bullet.test(line)) return false;
    if (tagged.test(line)) return true;
  }
  return false;
}

/** Plain answer text for the clipboard and subsequent conversation history. */
export function withoutFindingTags(text: string) {
  return text.replace(/^(\s*[-*•]\s+)[a-z]+\s*::[ \t]*/gmu, "$1");
}

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;

export function isPropertyHref(href: string): boolean {
  const prefix = "/properties/";
  return href.startsWith(prefix) && uuid.test(href.slice(prefix.length));
}

export function sourceHref(fact: Pick<EvidenceFact, "id" | "tool" | "source">, propertyIds: readonly string[] = []) {
  if (fact.tool === "get_domain_knowledge" || /מדריך/u.test(fact.source)) return null;
  const [, embedded] = /^(?:listing|price|appraisal|contact):([^:]+)/u.exec(fact.id) ?? [];
  const id = embedded ?? (propertyIds.length === 1 ? propertyIds[0] : undefined);
  return id && uuid.test(id) ? `/properties/${id}` : null;
}

export function findingType(fact: EvidenceFact): FindingType {
  if (fact.kind === "missing") return "missing";
  if (fact.tool === "price_check") return "price";
  if (fact.id.startsWith("contact:")) return "legal";
  if (/המועד עבר|המועד שלהם עבר|המועד להגשה עבר/u.test(fact.text)) return "risk";
  return "fact";
}

/** Minimal evidence shape needed to group citations into display sources. */
export type SourceRef = {
  ref: string;
  href?: string | null;
  chip: string;
  source: string;
  /** Tooltip text for the chip. */
  text?: string;
};

/** Property labels already shown in the answer's cards; used only to tell same-titled sources apart. */
export type SourceProperty = { id: string; title?: string | null; address?: string | null };

export type DisplaySource = {
  key: string;
  /** Sequential display number, 1..n in first-appearance order in the answer. */
  number: number;
  label: string;
  href: string | null;
  /** Refs ([E#]) that resolve to this source. */
  refs: string[];
  text: string;
};

export type SourceModel = {
  sources: DisplaySource[];
  /** [E#] -> display number of its source. */
  numberByRef: Map<string, number>;
  /** A single source needs no inline numbers; the sources row alone is enough. */
  showInline: boolean;
};

const markerPattern = /\[(E\d+(?:\s*,\s*E\d+)*)\]/gu;

function propertyIdOf(href: string | null | undefined): string | null {
  return href && isPropertyHref(href) ? href.slice("/properties/".length).toLowerCase() : null;
}

function sourceKey(item: SourceRef): string {
  const id = propertyIdOf(item.href);
  if (id) return `property:${id}`;
  return `title:${(item.chip || item.source).trim()}`;
}

function propertyHint(id: string, properties: readonly SourceProperty[]): string | null {
  const card = properties.find(p => p.id.toLowerCase() === id);
  if (!card) return null;
  const address = card.address?.trim();
  const street = address?.split(",")[0]?.trim();
  if (street) return street;
  const title = card.title?.trim();
  return title || null;
}

/**
 * Groups cited evidence into display sources: same property page (href) → one source;
 * without a link, same chip title → one source. Numbers follow first appearance in the text.
 */
export function buildSourceModel(text: string, refs: readonly SourceRef[], properties: readonly SourceProperty[] = []): SourceModel {
  const byRef = new Map(refs.map(item => [item.ref, item]));
  const groups = new Map<string, DisplaySource>();
  const numberByRef = new Map<string, number>();
  const visible = text.replace(/\[[^\]]*$/u, "");
  for (const match of visible.matchAll(markerPattern)) {
    for (const ref of match[1]!.split(/\s*,\s*/u)) {
      const item = byRef.get(ref);
      if (!item || numberByRef.has(ref)) continue;
      const key = sourceKey(item);
      let group = groups.get(key);
      if (!group) {
        const href = propertyIdOf(item.href) ? item.href! : null;
        group = { key, number: groups.size + 1, label: (item.chip || item.source).trim(), href, refs: [], text: "" };
        groups.set(key, group);
      }
      group.refs.push(ref);
      numberByRef.set(ref, group.number);
    }
  }
  const sources = [...groups.values()];
  const labelCount = new Map<string, number>();
  for (const s of sources) labelCount.set(s.label, (labelCount.get(s.label) ?? 0) + 1);
  for (const s of sources) {
    const id = s.key.startsWith("property:") ? s.key.slice("property:".length) : null;
    const hint = id && (labelCount.get(s.label) ?? 0) > 1 ? propertyHint(id, properties) : null;
    if (hint && !s.label.includes(hint)) s.label = `${s.label} · ${hint}`;
    s.text = [...new Set(s.refs.map(ref => byRef.get(ref)?.text ?? "").filter(Boolean))].join("\n");
  }
  return { sources, numberByRef, showInline: sources.length > 1 };
}

/**
 * Display numbers for one citation cluster (one or more adjacent [E#]).
 * Duplicates that resolve to the same source are collapsed; order is by first appearance.
 */
export function citationNumbers(refs: readonly string[], model: SourceModel): number[] {
  if (!model.showInline) return [];
  const out: number[] = [];
  for (const ref of refs) {
    const n = model.numberByRef.get(ref);
    if (n != null && !out.includes(n)) out.push(n);
  }
  return out;
}
