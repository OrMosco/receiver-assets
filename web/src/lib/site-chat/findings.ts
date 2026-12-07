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
