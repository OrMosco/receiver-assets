import { daysLeft, expiresAtFromScanned } from "@/lib/days";
import type { PropertyDetail } from "@/lib/data/repository";

const SCANNED_AT = "2026-10-01T06:00:00.000Z";
const EXPIRES_AT = expiresAtFromScanned(SCANNED_AT);

/**
 * Fixture for the mock route. It uses the same property-detail shape as a
 * listing from the repository, with no auction date and no document file,
 * so the existing cards render their empty-field copy.
 */
export const benYehudaProperty: PropertyDetail = {
  id: "50000000-0000-4000-8000-000000000178",
  lawyer_email: "aharoni@example.com",
  lawyer_phone: "03-5551234",
  law_firm: "אהרוני ושות'",
  address: "בן יהודה 178א",
  city: "תל אביב-יפו",
  property_type: "commercial",
  name: "בן יהודה 178א",
  normalized_address: "בן יהודה 178א",
  area_id: null,
  area: null,
  size_sqm: 1341,
  gush: 7081,
  helka: 142,
  sub_helka: null,
  rooms: null,
  min_price: null,
  auction_at: null,
  market_comparison: null,
  avg_price_per_sqm: null,
  recommended_bid: null,
  receiver_id: "20000000-0000-4000-8000-000000000178",
  receiver: {
    id: "20000000-0000-4000-8000-000000000178",
    name: "עו״ד אהרוני",
    law_firm: "אהרוני ושות'",
  },
  document_url: null,
  image_url: null,
  image_source: null,
  image_is_illustrative: false,
  image_captured_at: null,
  status: "active",
  scanned_at: SCANNED_AT,
  expires_at: EXPIRES_AT,
  is_archived: false,
  archived_at: null,
  dedup_key: "mock-ben-yehuda-178a",
  created_at: SCANNED_AT,
  updated_at: SCANNED_AT,
  days_left: daysLeft(EXPIRES_AT),
  days_to_auction: null,
};

/** Default extra info for בן יהודה 178א. Section titles are free text from the source. */
export const benYehudaExtraInfo = {
  updatedAt: "2026-10-26",
  sections: [
    {
      id: "appraisal",
      title: "שמאות",
      kind: "facts",
      source: { doc: "שמאות", page: 4 },
      items: [
        { label: "הכנסה חודשית", value: 50000, type: "money" },
        { label: "דיירים מוגנים", value: "אין", type: "text" },
        { label: "שכירויות ארוכות", value: "אין", type: "text" },
        { label: "שימור", value: "לא", type: "text" },
        { label: "זכויות", value: "כ-1,341 מ״ר ברוטו", type: "area" },
        { label: "פוטנציאל", value: "14 עד 21 יח״ד + מסחר", type: "text" },
        { label: "שטח רשום", value: null, type: "area" },
      ],
    },
    {
      id: "plot",
      title: "נתוני מגרש",
      kind: "facts",
      items: [
        { label: "מיקום", value: "קו שלישי לים", type: "text" },
        { label: "ייעוד", value: "מסחרי רובע 3", type: "text" },
        { label: "מרתפים", value: "2 מרתפים, 221 מ״ר", type: "area" },
        { label: "זיקת הנאה", value: "4 מ׳ בחזית", type: "text" },
        { label: "תאריך מדידה", value: "2026-09-12", type: "date" },
      ],
    },
    {
      id: "note",
      title: "חשוב לדעת",
      kind: "note",
      items: [
        {
          text: "ניתן לתאם ביקור בבניין. לשאלות על חישוב הזכויות אפשר לפנות גם לאדריכל אליאב זכרוביץ.",
        },
        { text: "   " },
      ],
    },
    {
      id: "summary",
      title: "תקציר מסמכים",
      kind: "summary",
      items: [
        { text: "זכויות הבנייה: כ-1,341 מ״ר ברוטו.", source: { doc: "שמאות", page: 4 } },
        { text: "הייעוד מסחרי, רובע 3.", source: { doc: "תב״ע", page: 2 } },
        { text: "שני מרתפים בשטח כולל של 221 מ״ר.", source: { doc: "תוכנית מדידה", page: 7 } },
        { text: "זיקת הנאה ברוחב 4 מ׳ בחזית.", source: { doc: "נסח", page: 1 } },
        { text: "פוטנציאל של 14 עד 21 יח״ד ומסחר.", source: { doc: "חוות דעת", page: 3 } },
      ],
    },
    {
      id: "files",
      title: "מסמכים להורדה",
      kind: "files",
      items: [
        {
          title: "טבלת שטחי דירות",
          href: "/mock/files/apartment-areas.pdf",
          fileType: "pdf",
          date: "2026-09-12",
        },
        {
          title: "חישוב זכויות",
          href: "/mock/files/rights-calculation.xlsx",
          fileType: "xlsx",
          date: "2026-09-18",
        },
      ],
    },
    {
      id: "updates",
      title: "עדכונים",
      kind: "timeline",
      items: [
        { date: "2026-10-26", label: "26.10", text: "עודכן ממכרז למכר רגיל, לפי עו״ד אהרוני" },
        { date: "2026-09-18", label: "18.09", text: "צורף חישוב זכויות מעודכן" },
        { date: "2026-09-12", label: "12.09", text: "נוספה טבלת שטחי דירות" },
      ],
    },
  ],
};

/**
 * A second payload with different titles. `ledger` is not a known kind and
 * falls back to facts. `mystery` has no fact-shaped items and is skipped.
 */
export const otherExtraInfo = {
  updatedAt: "2026-09-01",
  sections: [
    {
      id: "tabu",
      title: "נתוני טאבו",
      kind: "ledger",
      items: [
        { label: "גוש", value: "7081", type: "text" },
        { label: "חלקה", value: 142, type: "number" },
        { label: "בעלות", value: "פרטית", type: "text" },
      ],
    },
    {
      id: "junk",
      title: "לא לשימוש",
      kind: "mystery",
      items: [{ nope: true }, ""],
    },
    {
      id: "visit",
      title: "סיכום ביקור",
      kind: "note",
      items: [{ text: "הבניין פתוח לביקור בתיאום מראש." }],
    },
    {
      id: "permits",
      title: "היתרים",
      kind: "summary",
      items: [{ text: "היתר לשימוש חורג עד 2028.", source: { doc: "היתר", page: 2 } }],
    },
    {
      id: "field-files",
      title: "קבצים מהשטח",
      kind: "files",
      items: [
        {
          title: "צילום חזית",
          href: "/mock/files/facade.pdf",
          fileType: "pdf",
          date: "2026-08-01",
        },
      ],
    },
    {
      id: "changes",
      title: "מה השתנה",
      kind: "timeline",
      items: [{ date: "2026-08-01", label: "01.08", text: "נוסף צילום חזית." }],
    },
  ],
};
