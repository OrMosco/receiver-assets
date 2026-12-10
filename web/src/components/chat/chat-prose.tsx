import Link from "next/link";
import { BanknoteIcon, BuildingIcon, CloseIcon, FileIcon, GavelIcon, WarningIcon } from "@/components/icons";
import { splitCited } from "@/lib/property-agent/citations";
import type { EvidenceRef } from "@/lib/property-agent/chat-types";
import { buildSourceModel, citationNumbers, isPropertyHref, parseFindings, type FindingType, type SourceProperty } from "@/lib/site-chat/findings";
import type { ChatCard } from "@/lib/site-chat/inventory";

const tiles = {
  price: [BanknoteIcon, "bg-primary text-primary-foreground"],
  fact: [BuildingIcon, "bg-primary text-primary-foreground"],
  legal: [GavelIcon, "bg-title text-primary-foreground"],
  planning: [FileIcon, "bg-title text-primary-foreground"],
  risk: [WarningIcon, "bg-warning-tint text-warning-text"],
  missing: [CloseIcon, "bg-destructive text-primary-foreground"],
} as const satisfies Record<FindingType, readonly [typeof FileIcon, string]>;

// Not <sup>: the browser shrinks and raises it, which clipped the digits in RTL on mobile.
const numberClass = "relative -top-1.5 mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-md border border-border bg-surface px-1 align-baseline text-micro leading-none text-muted tabular-nums";
const chipNumberClass = "inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-md border border-border bg-card px-1 text-micro leading-none text-muted tabular-nums";
const sourceClass = "inline-flex scroll-m-8 items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Props = { messageId: string; text: string; refs: EvidenceRef[]; streaming: boolean; cards?: readonly ChatCard[] };

export function ChatProse({ messageId, text, refs, streaming, cards = [] }: Props) {
  const { findings, summary, pending } = parseFindings(text, streaming);
  const properties: SourceProperty[] = cards.map(card => ({ id: card.id, title: card.title, address: card.address }));
  const model = buildSourceModel(text, refs, properties);
  const sources = model.sources;
  const sourceId = (number: number) => `source-${messageId}-${number}`;

  function renderText(line: string) {
    return splitCited(line).map((part, index) => {
      if (part.type === "text") return part.text;
      const numbers = citationNumbers(part.refs, model);
      if (numbers.length === 0) return null;
      return (
        <span key={index} className="inline-flex gap-0.5 align-baseline">
          {numbers.map(number => (
            <a key={number} href={`#${sourceId(number)}`} aria-label={`מקור ${number}`}
              className={`${numberClass} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              onClick={event => {
                event.preventDefault();
                const source = document.getElementById(sourceId(number));
                source?.focus({ preventScroll: true });
                source?.scrollIntoView({ block: "nearest" });
              }}>
              {number}
            </a>
          ))}
        </span>
      );
    });
  }

  // A partial prefix can span several streamed chunks. Show the sentence as
  // soon as it starts, while keeping the writer's formatting out of the UI.
  const openLine = pending?.replace(/^\s*[-*•]\s+[a-z]+\s*::\s*/u, "") ?? "";
  const pendingText = pending && /^\s*[-*•](?:\s+[a-z]*\s*:?:?)?$/u.test(pending) ? "" : openLine;
  const prose = [summary, pendingText].filter(Boolean).join("\n");
  return (
    <div className="space-y-3">
      {findings.length > 0 && (
        <ul className="space-y-2">
          {findings.map((finding, index) => {
            const [Icon, color] = tiles[finding.type];
            return (
              <li key={index} className={`flex items-start gap-2 ${streaming ? "motion-safe:transition motion-safe:duration-200 motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0" : ""}`}>
                <span className={`mt-1 inline-flex size-5 shrink-0 items-center justify-center rounded-md ${color}`}><Icon className="size-3.5" /></span>
                <span className="text-body-lg leading-7">{renderText(finding.text)}</span>
              </li>
            );
          })}
        </ul>
      )}
      {(prose || streaming) && <p className="text-body-lg leading-7 whitespace-pre-line">
        {renderText(prose)}
        {streaming && <span aria-hidden className="ms-1 inline-block h-4 w-0.5 bg-foreground align-middle motion-safe:animate-pulse" />}
      </p>}
      {sources.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-meta text-muted">מקורות</span>
          {sources.map(item => {
            const contents = <>{model.showInline && <span className={chipNumberClass}>{item.number}</span>}<FileIcon className="size-3 shrink-0" /><span className="line-clamp-2 max-w-56 leading-4">{item.label}</span></>;
            const attrs = { id: sourceId(item.number), className: sourceClass, title: item.text || undefined };
            return item.href && isPropertyHref(item.href)
              ? <Link key={item.key} {...attrs} href={item.href}>{contents}</Link>
              : <span key={item.key} {...attrs} tabIndex={-1}>{contents}</span>;
          })}
        </div>
      )}
    </div>
  );
}
