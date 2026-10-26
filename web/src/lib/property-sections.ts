import type {
  DocumentFact,
  DownloadableDocument,
  PropertyUpdate,
  SaleKind,
} from "@/lib/property-info";
import {
  filledPropertyDetails,
  type PropertyDetailItem,
} from "@/lib/property-details";

export type LastUpdated = {
  date: string;
  label: string;
};

export type PropertySectionInput = {
  saleKind: SaleKind | null;
  details: readonly PropertyDetailItem[];
  lawyerNote: string | null;
  summary: readonly DocumentFact[];
  documents: readonly DownloadableDocument[];
  lastUpdated: LastUpdated | null;
  updates: readonly PropertyUpdate[];
};

/** Blank or missing text. A non-empty string is returned unchanged. */
export function presentText(value: string | null | undefined): string | null {
  if (value == null || value.trim() === "") return null;
  return value;
}

export function filledDocumentFacts(items: readonly DocumentFact[]): DocumentFact[] {
  return items.filter((item) => presentText(item.fact) !== null);
}

export function filledDownloads(items: readonly DownloadableDocument[]): DownloadableDocument[] {
  return items.filter((item) => presentText(item.title) !== null && presentText(item.href) !== null);
}

export function filledUpdates(items: readonly PropertyUpdate[]): PropertyUpdate[] {
  return items.filter((item) => presentText(item.text) !== null);
}

export function presentLastUpdated(value: LastUpdated | null | undefined): LastUpdated | null {
  if (value == null) return null;
  if (presentText(value.date) === null || presentText(value.label) === null) return null;
  return value;
}

/**
 * Sections with nothing to show are omitted. Detail rows, facts, files,
 * and timeline entries with an empty value are dropped before that decision.
 */
export function visiblePropertySections(input: PropertySectionInput) {
  const details = filledPropertyDetails(input.details);
  const summary = filledDocumentFacts(input.summary);
  const documents = filledDownloads(input.documents);
  const updates = filledUpdates(input.updates);
  const lastUpdated = presentLastUpdated(input.lastUpdated);
  const lawyerNote = presentText(input.lawyerNote);
  const saleKind = input.saleKind === "regular" || input.saleKind === "auction" ? input.saleKind : null;
  return {
    saleKind,
    details,
    lawyerNote,
    summary,
    documents,
    lastUpdated,
    updates,
    showSale: saleKind !== null,
    showDetails: details.length > 0,
    showLawyerNote: lawyerNote !== null,
    showSummary: summary.length > 0,
    showDocuments: documents.length > 0,
    showUpdates: lastUpdated !== null || updates.length > 0,
  };
}
