import type { ComponentType } from "react";
import { ExtraInfoGate } from "@/components/extra-info-gate";
import { FileIcon, InfoIcon, SheetIcon } from "@/components/icons";
import { PropertyDetailsCard } from "@/components/property-details-card";
import {
  extraInfoBlocks,
  fileGlyphKind,
  parseExtraInfo,
  type ExtraInfoKind,
  type ParsedFileItem,
  type ParsedSection,
  type ParsedTimelineItem,
} from "@/lib/extra-info";

const sectionClass = "rounded-2xl border border-border bg-card p-5 shadow-sm";
const sourceChipClass =
  "inline-flex h-6 max-w-full shrink-0 items-center rounded-lg bg-tint px-2.5 text-chip text-title";
const typeChipClass =
  "inline-flex h-6 items-center rounded-lg border border-border bg-secondary px-2.5 text-chip text-foreground";

type SectionRenderer = ComponentType<{ section: ParsedSection }>;

/**
 * The only place a section kind becomes a component. A later json-render
 * swap replaces this map and leaves the property page alone.
 */
const sectionRenderers = {
  facts: FactsSection,
  note: NoteSection,
  summary: SummarySection,
} satisfies Record<ExtraInfoKind, SectionRenderer>;

/**
 * Renders extra info under the existing property cards. Returns null when the
 * payload is missing or empty, so the page stays unchanged.
 * Order: last-updated line, generic sections, downloads, timeline.
 */
export function ExtraInfo({ value }: { value: unknown }) {
  const parsed = parseExtraInfo(value);
  if (!parsed) return null;

  return (
    <ExtraInfoGate>
      {extraInfoBlocks(parsed).map((block) => {
        if (block.type === "updatedAt") {
          return <UpdatedLine key="updated-at" dateTime={block.dateTime} label={block.label} />;
        }
        if (block.type === "section") {
          const Renderer = sectionRenderers[block.section.kind];
          return <Renderer key={block.section.id} section={block.section} />;
        }
        if (block.type === "files") return <FilesBlock key="files" items={block.items} />;
        return <TimelineBlock key="timeline" items={block.items} />;
      })}
    </ExtraInfoGate>
  );
}

function UpdatedLine({ dateTime, label }: { dateTime: string | null; label: string }) {
  return (
    <p className="text-body font-medium text-foreground">
      עודכן לאחרונה: {dateTime ? <time dateTime={dateTime}>{label}</time> : label}
    </p>
  );
}

function FactsSection({ section }: { section: ParsedSection }) {
  if (section.kind !== "facts") return null;
  return (
    <PropertyDetailsCard
      title={section.title}
      sourceLabel={section.sourceLabel}
      items={section.items.map((item) => ({
        label: item.label,
        value: item.value,
        type: item.type,
        sourceLabel: item.sourceLabel,
      }))}
    />
  );
}

function SectionHeading({
  id,
  title,
  sourceLabel,
}: {
  id: string;
  title: string;
  sourceLabel: string | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 id={id} className="text-h3 text-title">
        {title}
      </h2>
      {sourceLabel ? <SourceChip label={sourceLabel} /> : null}
    </div>
  );
}

function SourceChip({ label }: { label: string }) {
  return (
    <span className={sourceChipClass}>
      <span className="sr-only">מקור: </span>
      {label}
    </span>
  );
}

function NoteSection({ section }: { section: ParsedSection }) {
  if (section.kind !== "note") return null;
  const headingId = `${section.id}-title`;
  return (
    <section className="rounded-2xl border border-primary bg-tint p-5" aria-labelledby={headingId}>
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-title">
          <InfoIcon />
        </span>
        <div className="min-w-0">
          <SectionHeading id={headingId} title={section.title} sourceLabel={section.sourceLabel} />
          <div className="mt-2 space-y-2">
            {section.items.map((item, index) => (
              <p key={`${headingId}-${index}`} className="text-body leading-6 text-foreground">
                {item.text}
              </p>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function SummarySection({ section }: { section: ParsedSection }) {
  if (section.kind !== "summary") return null;
  const headingId = `${section.id}-title`;
  return (
    <section className={sectionClass} aria-labelledby={headingId}>
      <SectionHeading id={headingId} title={section.title} sourceLabel={section.sourceLabel} />
      <ul className="mt-3">
        {section.items.map((item, index) => (
          <li
            key={`${headingId}-${index}`}
            className="flex flex-col items-start gap-2 border-b border-border py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <p className="min-w-0 text-body leading-6 text-foreground">{item.text}</p>
            {item.sourceLabel ? <SourceChip label={item.sourceLabel} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function FilesBlock({ items }: { items: readonly ParsedFileItem[] }) {
  return (
    <section className={sectionClass} aria-labelledby="extra-files-title">
      <SectionHeading id="extra-files-title" title="מסמכים להורדה" sourceLabel={null} />
      <ul className="mt-3 divide-y divide-border">
        {items.map((file) => (
          <li key={file.href}>
            <FileLink file={file} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function FileLink({ file }: { file: ParsedFileItem }) {
  const glyph = fileGlyphKind(file.fileType, file.href);
  const name = downloadName(file.href);
  return (
    <a
      href={file.href}
      download={name}
      className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-title/15 text-title">
        {glyph === "sheet" ? <SheetIcon /> : <FileIcon />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-medium text-foreground">{file.title}</span>
        {file.fileType || file.dateLabel ? (
          <span className="mt-1 flex flex-wrap items-center gap-2">
            {file.fileType ? <span className={typeChipClass}>{file.fileType}</span> : null}
            {file.dateLabel ? (
              <time dateTime={file.dateTime ?? undefined} className="text-meta text-muted">
                {file.dateLabel}
              </time>
            ) : null}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-chip text-primary">הורדה</span>
    </a>
  );
}

function TimelineBlock({ items }: { items: readonly ParsedTimelineItem[] }) {
  return (
    <section className={sectionClass} aria-labelledby="extra-timeline-title">
      <SectionHeading id="extra-timeline-title" title="עדכונים" sourceLabel={null} />
      <ol className="mt-3">
        {items.map((item, index) => (
          <TimelineRow key={`${item.dateTime ?? "event"}-${index}`} item={item} index={index} last={index === items.length - 1} />
        ))}
      </ol>
    </section>
  );
}

function TimelineRow({ item, index, last }: { item: ParsedTimelineItem; index: number; last: boolean }) {
  return (
    <li className="flex gap-3">
      <div className="flex w-2 shrink-0 flex-col items-center" aria-hidden>
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${index === 0 ? "bg-primary" : "bg-input"}`} />
        {last ? null : <span className="mt-1 w-px flex-1 bg-border" />}
      </div>
      <p className={last ? "text-body leading-6 text-foreground" : "pb-4 text-body leading-6 text-foreground"}>
        {item.label && item.dateTime ? (
          <time dateTime={item.dateTime} className="text-chip text-title">
            {item.label}
          </time>
        ) : item.label ? (
          <span className="text-chip text-title">{item.label}</span>
        ) : null}
        {item.label ? ": " : null}
        {item.text}
      </p>
    </li>
  );
}

function downloadName(href: string): string | undefined {
  const path = href.split("?")[0] ?? href;
  const name = path.split("/").pop();
  if (!name || !name.includes(".")) return undefined;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}
