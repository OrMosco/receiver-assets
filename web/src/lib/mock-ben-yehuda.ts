import type { DocumentFact, DownloadableDocument, PropertyUpdate } from "@/lib/property-info";
import type { PropertyDetailItem } from "@/lib/property-details";

export const mockDetailModes = ["default", "3", "25"] as const;
export type MockDetailMode = (typeof mockDetailModes)[number];

export const mockDataModes = ["full", "minimal"] as const;
export type MockDataMode = (typeof mockDataModes)[number];

/** Days until the auction, used only when the sale kind is `auction`. */
export const benYehudaAuctionDays = 18;

export const benYehudaLawyerNote =
  "ניתן לתאם ביקור בבניין. לשאלות על חישוב הזכויות אפשר לפנות גם לאדריכל אליאב זכרוביץ.";

/**
 * Hardcoded facts for בן יהודה 178א. Not loaded from the database.
 * Area phrases keep the lawyer's wording; pure numbers are formatted.
 */
export const benYehudaDetails = [
  { label: "הכנסה חודשית", value: 50000, type: "money" },
  { label: "דיירים מוגנים", value: "אין", type: "text" },
  { label: "שכירויות ארוכות", value: "אין", type: "text" },
  { label: "שימור", value: "לא", type: "text" },
  { label: "מיקום", value: "קו שלישי לים", type: "text" },
  { label: "ייעוד", value: "מסחרי רובע 3", type: "text" },
  { label: "זכויות", value: "כ-1,341 מ״ר ברוטו", type: "area" },
  { label: "פוטנציאל", value: "14 עד 21 יח״ד + מסחר", type: "text" },
  { label: "מרתפים", value: "2 מרתפים, 221 מ״ר", type: "area" },
  { label: "זיקת הנאה", value: "4 מ׳ בחזית", type: "text" },
] as const satisfies readonly PropertyDetailItem[];

/**
 * Extra rows so the details grid can be reviewed at 25 items.
 * They are not part of the Ben Yehuda record shown by default.
 */
const benYehudaDensityDetails = [
  { label: "גוש", value: "7081", type: "text" },
  { label: "חלקה", value: "142", type: "text" },
  { label: "קומות", value: 6, type: "number" },
  { label: "שטח מגרש", value: 486, type: "area" },
  { label: "שטח עיקרי", value: 912, type: "area" },
  { label: "שטח שירות", value: 208, type: "area" },
  { label: "חניות", value: 8, type: "number" },
  { label: "מחסנים", value: 4, type: "number" },
  { label: "מרפסות", value: 11, type: "number" },
  { label: "ארנונה שנתית", value: 86000, type: "money" },
  { label: "דמי שכירות ראויים", value: 42000, type: "money" },
  { label: "חזית מסחרית", value: 18, type: "area" },
  { label: "מצב הנכס", value: "נדרש שיפוץ", type: "text" },
  { label: "חדר מדרגות", value: "משותף", type: "text" },
  { label: "הערת אזהרה", value: "אין", type: "text" },
] as const satisfies readonly PropertyDetailItem[];

export function detailsForMode(mode: MockDetailMode): PropertyDetailItem[] {
  if (mode === "3") return benYehudaDetails.slice(0, 3).map((item) => ({ ...item }));
  if (mode === "25") return [...benYehudaDetails, ...benYehudaDensityDetails].map((item) => ({ ...item }));
  return benYehudaDetails.map((item) => ({ ...item }));
}

/**
 * Two real facts, plus empty rows the page must skip.
 * `?data=minimal` uses this list and omits notes, documents, and the timeline.
 */
const benYehudaMinimalDetails = [
  benYehudaDetails[0],
  { label: "שטח רשום", value: null, type: "area" },
  { label: "הערה פנימית", value: "   ", type: "text" },
  benYehudaDetails[1],
] as const satisfies readonly PropertyDetailItem[];

export type MockPropertyData = {
  details: PropertyDetailItem[];
  lawyerNote: string | null;
  summary: readonly DocumentFact[];
  documents: readonly DownloadableDocument[];
  lastUpdated: { date: string; label: string } | null;
  updates: readonly PropertyUpdate[];
};

export function mockPropertyData(mode: MockDataMode, detailMode: MockDetailMode = "default"): MockPropertyData {
  if (mode === "minimal") {
    return {
      details: benYehudaMinimalDetails.map((item) => ({ ...item })),
      lawyerNote: null,
      summary: [],
      documents: [],
      lastUpdated: null,
      updates: [],
    };
  }
  return {
    details: detailsForMode(detailMode),
    lawyerNote: benYehudaLawyerNote,
    summary: benYehudaDocumentSummary,
    documents: benYehudaDownloads,
    lastUpdated: benYehudaLastUpdated,
    updates: benYehudaUpdates,
  };
}

export const benYehudaDocumentSummary: readonly DocumentFact[] = [
  { fact: "זכויות הבנייה: כ-1,341 מ״ר ברוטו.", source: "שמאות, עמ׳ 4" },
  { fact: "הייעוד מסחרי, רובע 3.", source: "תב״ע, עמ׳ 2" },
  { fact: "שני מרתפים בשטח כולל של 221 מ״ר.", source: "תוכנית מדידה, עמ׳ 7" },
  { fact: "זיקת הנאה ברוחב 4 מ׳ בחזית.", source: "נסח, עמ׳ 1" },
  { fact: "פוטנציאל של 14 עד 21 יח״ד ומסחר.", source: "חוות דעת, עמ׳ 3" },
];

export const benYehudaDownloads: readonly DownloadableDocument[] = [
  {
    title: "טבלת שטחי דירות",
    typeLabel: "PDF",
    extension: "pdf",
    date: "2026-09-12",
    dateLabel: "12.09.2026",
    href: "/mock/files/apartment-areas.pdf",
    fileName: "apartment-areas.pdf",
  },
  {
    title: "חישוב זכויות",
    typeLabel: "XLSX",
    extension: "xlsx",
    date: "2026-09-18",
    dateLabel: "18.09.2026",
    href: "/mock/files/rights-calculation.xlsx",
    fileName: "rights-calculation.xlsx",
  },
];

export const benYehudaLastUpdated = {
  date: "2026-10-26",
  label: "26.10.2026",
};

export const benYehudaUpdates: readonly PropertyUpdate[] = [
  {
    date: "2026-10-26",
    label: "26.10",
    text: "עודכן ממכרז למכר רגיל, לפי עו״ד אהרוני",
  },
  {
    date: "2026-09-18",
    label: "18.09",
    text: "צורף חישוב זכויות מעודכן",
  },
  {
    date: "2026-09-12",
    label: "12.09",
    text: "נוספה טבלת שטחי דירות",
  },
];
