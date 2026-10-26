import { AuctionCountdownBadge } from "@/components/days-left-badge";
import { FileIcon, InfoIcon, SheetIcon } from "@/components/icons";
import { PropertyDetailsCard } from "@/components/property-details-card";
import type {
  DocumentFact,
  DownloadableDocument,
  PropertyUpdate,
  SaleKind,
} from "@/lib/property-info";
import type { PropertyDetailItem } from "@/lib/property-details";
import { presentText, visiblePropertySections, type LastUpdated } from "@/lib/property-sections";

const sectionClass = "rounded-2xl border border-border bg-card p-5 shadow-sm";
const sourceChipClass =
  "inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-lg bg-tint px-2.5 text-chip text-title";
const typeChipClass =
  "inline-flex h-6 items-center rounded-lg border border-border bg-secondary px-2.5 text-chip text-foreground";

export function PropertyVariableInfo({
  saleKind,
  daysToAuction,
  details,
  detailsExpanded = false,
  lawyerNote,
  summary,
  documents,
  lastUpdated,
  updates,
}: {
  saleKind: SaleKind | null;
  /** Passed through for an auction. A regular sale does not render the countdown. */
  daysToAuction: number | null;
  details: readonly PropertyDetailItem[];
  detailsExpanded?: boolean;
  lawyerNote: string | null;
  summary: readonly DocumentFact[];
  documents: readonly DownloadableDocument[];
  lastUpdated: LastUpdated | null;
  updates: readonly PropertyUpdate[];
}) {
  const visible = visiblePropertySections({
    saleKind,
    details,
    lawyerNote,
    summary,
    documents,
    lastUpdated,
    updates,
  });
  if (
    !visible.showSale &&
    !visible.showDetails &&
    !visible.showLawyerNote &&
    !visible.showSummary &&
    !visible.showDocuments &&
    !visible.showUpdates
  ) {
    return null;
  }

  return (
    <div className="space-y-4">
      {visible.saleKind ? <SaleKindSection kind={visible.saleKind} daysToAuction={daysToAuction} /> : null}
      {visible.showDetails ? (
        <PropertyDetailsCard
          key={`${visible.details.length}:${detailsExpanded ? "open" : "closed"}`}
          items={visible.details}
          initiallyExpanded={detailsExpanded}
        />
      ) : null}
      {visible.lawyerNote ? <LawyerNoteSection note={visible.lawyerNote} /> : null}
      {visible.showSummary ? <DocumentSummarySection items={visible.summary} /> : null}
      {visible.showDocuments ? <DocumentDownloadsSection documents={visible.documents} /> : null}
      {visible.showUpdates ? (
        <UpdatesSection lastUpdated={visible.lastUpdated} updates={visible.updates} />
      ) : null}
    </div>
  );
}

export function SaleKindSection({
  kind,
  daysToAuction,
}: {
  kind: SaleKind;
  daysToAuction: number | null;
}) {
  const label = kind === "auction" ? "מכרז" : "מכר רגיל";
  return (
    <section className={sectionClass} aria-labelledby="sale-kind-heading">
      <h2 id="sale-kind-heading" className="text-h3 text-title">
        סוג מכירה
      </h2>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <p className="text-body font-medium text-foreground">{label}</p>
        {kind === "auction" ? <AuctionCountdownBadge days={daysToAuction} /> : null}
      </div>
    </section>
  );
}

function LawyerNoteSection({ note }: { note: string }) {
  return (
    <section className="rounded-2xl border border-primary bg-tint p-5" aria-labelledby="lawyer-note-heading">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-title">
          <InfoIcon />
        </span>
        <div className="min-w-0">
          <h2 id="lawyer-note-heading" className="text-h3 text-title">
            חשוב לדעת
          </h2>
          <p className="mt-2 text-body leading-6 text-foreground">{note}</p>
        </div>
      </div>
    </section>
  );
}

function DocumentSummarySection({ items }: { items: readonly DocumentFact[] }) {
  if (items.length === 0) return null;
  return (
    <section className={sectionClass} aria-labelledby="document-summary-heading">
      <h2 id="document-summary-heading" className="text-h3 text-title">
        תקציר מסמכים
      </h2>
      <ul className="mt-3">
        {items.map((item) => (
          <li
            key={item.source}
            className="flex flex-col items-start gap-2 border-b border-border py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <p className="min-w-0 text-body leading-6 text-foreground">{item.fact}</p>
            {presentText(item.source) ? (
              <span className={sourceChipClass}>
                <span className="sr-only">מקור: </span>
                {item.source}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function DocumentDownloadsSection({ documents }: { documents: readonly DownloadableDocument[] }) {
  if (documents.length === 0) return null;
  return (
    <section className={sectionClass} aria-labelledby="document-downloads-heading">
      <h2 id="document-downloads-heading" className="text-h3 text-title">
        מסמכים להורדה
      </h2>
      <ul className="mt-3 divide-y divide-border">
        {documents.map((document) => (
          <li key={document.href}>
            <a
              href={document.href}
              download={document.fileName}
              className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-title/15 text-title">
                {document.extension === "pdf" ? <FileIcon /> : <SheetIcon />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-body font-medium text-foreground">{document.title}</span>
                {presentText(document.typeLabel) || (presentText(document.date) && presentText(document.dateLabel)) ? (
                  <span className="mt-1 flex flex-wrap items-center gap-2">
                    {presentText(document.typeLabel) ? (
                      <span className={typeChipClass}>{document.typeLabel}</span>
                    ) : null}
                    {presentText(document.date) && presentText(document.dateLabel) ? (
                      <time dateTime={document.date} className="text-meta text-muted">
                        {document.dateLabel}
                      </time>
                    ) : null}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-chip text-primary">הורדה</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function UpdatesSection({
  lastUpdated,
  updates,
}: {
  lastUpdated: LastUpdated | null;
  updates: readonly PropertyUpdate[];
}) {
  if (!lastUpdated && updates.length === 0) return null;
  return (
    <section className={sectionClass} aria-labelledby="property-updates-heading">
      <h2 id="property-updates-heading" className="text-h3 text-title">
        עדכונים
      </h2>
      {lastUpdated ? (
        <p className="mt-3 text-body font-medium text-foreground">
          עודכן לאחרונה: <time dateTime={lastUpdated.date}>{lastUpdated.label}</time>
        </p>
      ) : null}
      {updates.length > 0 ? (
        <ol className={lastUpdated ? "mt-4" : "mt-3"}>
          {updates.map((update, index) => {
            const last = index === updates.length - 1;
            const when = presentText(update.date) && presentText(update.label) ? update : null;
            return (
              <li key={`${update.date}:${update.text}`} className="flex gap-3">
                <div className="flex w-2 shrink-0 flex-col items-center" aria-hidden>
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${index === 0 ? "bg-primary" : "bg-input"}`}
                  />
                  {last ? null : <span className="mt-1 w-px flex-1 bg-border" />}
                </div>
                <p className={last ? "text-body leading-6 text-foreground" : "pb-4 text-body leading-6 text-foreground"}>
                  {when ? (
                    <time dateTime={when.date} className="text-chip text-title">
                      {when.label}
                    </time>
                  ) : null}
                  {when ? ": " : null}
                  {update.text}
                </p>
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
