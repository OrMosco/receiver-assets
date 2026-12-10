/**
 * Display strings for the property-page mock. Unknown stays null.
 * Dates are dd.mm.yyyy. Money uses the shared shekel formatter.
 */

import { formatShekel } from "@/lib/format";
import type { PropertyType } from "@/lib/types";

const countFormat = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 });
const quantityFormat = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });

const MONTHS = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"] as const;

export function formatCount(value: number): string {
  return countFormat.format(value);
}

export function formatQuantity(value: number): string {
  return quantityFormat.format(value);
}

/** Drop owner/debtor names, ID numbers, and phones from titles and legal text. */
export function redactPersonal(text: string): string {
  const cleaned = text
    .replace(/(?:ת\.?\s*ז\.?|תעודת זהות|מספר זהות)\s*[:：]?\s*\d{5,9}/g, "")
    .replace(/(?:החייב|הבעלים|בעל הנכס|שם החייב|שם הבעלים)\s*[:：]\s*[^,.;\n|]{2,80}/g, "")
    .replace(/(?:טלפון(?:\s+נוסף)?\s*[:：]?\s*)?(?:\+?972[\s\-]?|0\d)[\d\s\-()]{7,}\d/g, "");
  return cleaned
    .replace(/\s*\|\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;])/g, "$1")
    .trim();
}

export type JerusalemParts = {
  day: string;
  month: string;
  year: string;
  hour: string;
  minute: string;
};

function parseTimestamp(iso: string): Date | null {
  const trimmed = iso.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    return new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])));
  }
  const normalized = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
  const withZone = /[+-]\d{2}$/.test(normalized) ? `${normalized}:00` : normalized;
  const date = new Date(withZone);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function jerusalemParts(iso: string): JerusalemParts | null {
  const date = parseTimestamp(iso);
  if (!date) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const day = pick("day");
  const month = pick("month");
  const year = pick("year");
  if (!day || !month || !year) return null;
  return { day, month, year, hour: pick("hour"), minute: pick("minute") };
}

/** Calendar date. A date-only string is not shifted across midnight. */
export function formatDotDate(iso: string): string | null {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (dateOnly) return `${dateOnly[3]}.${dateOnly[2]}.${dateOnly[1]}`;
  const parts = jerusalemParts(iso);
  if (!parts) return null;
  return `${parts.day}.${parts.month}.${parts.year}`;
}

export function auctionDateBlock(iso: string): { day: string; month: string; dateLine: string } | null {
  const parts = jerusalemParts(iso);
  if (!parts) return null;
  const monthName = MONTHS[Number(parts.month) - 1];
  if (!monthName) return null;
  const hasTime = /[T ]\d{2}:/.test(iso);
  const date = `${parts.day}.${parts.month}.${parts.year}`;
  return {
    day: String(Number(parts.day)),
    month: monthName,
    dateLine: hasTime ? `${date}, ${parts.hour}:${parts.minute}` : date,
  };
}

/** ISO string safe for `daysToAuction`, or null when the fixture date does not parse. */
export function normalizedTimestamp(iso: string): string | null {
  const date = parseTimestamp(iso);
  return date ? date.toISOString() : null;
}

/** Pull a גוש/חלקה parenthesis onto its own line so a closing paren cannot wrap alone. */
export function splitParcelTitle(title: string): { main: string; parcelNote: string | null } {
  const match = title.match(/\(([^)]*(?:גוש|חלקה)[^)]*)\)/);
  if (!match || match.index == null) return { main: glueUnits(title.trim()), parcelNote: null };
  const parcelNote = match[1]?.trim() || null;
  const before = title.slice(0, match.index).replace(/[\s]*[-–—,:]+\s*$/u, "").trim();
  const after = title.slice(match.index + match[0].length).replace(/^\s*[-–—,:]+\s*/u, "").trim();
  const main = glueUnits(
    [before, after].filter(Boolean).join(" ").replace(/\s{2,}/g, " ").replace(/[\s]*[-–—,:]+\s*$/u, "").trim(),
  );
  return { main: main || glueUnits(title.trim()), parcelNote };
}

export type ParcelNumbers = { gush: string; helka: string; sub: string | null };

/** גוש, חלקה, and תת-חלקה, including the "254/4" form. */
export function parseParcelNumbers(text: string): ParcelNumbers | null {
  const gush = /גוש\s*(\d+)/.exec(text);
  const helka = /(?<!תת[-\s]?)חלקה\s*(\d+)(?:\s*\/\s*(\d+))?/.exec(text);
  if (!gush?.[1] || !helka?.[1]) return null;
  const subWord = /תת[-\s]?חלקה\s*(\d+)/.exec(text);
  return { gush: gush[1], helka: helka[1], sub: subWord?.[1] ?? helka[2] ?? null };
}

/** Same גוש and חלקה. A missing תת-חלקה on one side still counts as the same parcel. */
export function sameParcelNumbers(left: string, right: string): boolean {
  const a = parseParcelNumbers(left);
  const b = parseParcelNumbers(right);
  if (!a || !b || a.gush !== b.gush || a.helka !== b.helka) return false;
  return a.sub == null || b.sub == null || a.sub === b.sub;
}

const PARCEL_SUFFIX = String.raw`\s*[א-ת]?(?:['׳'])?(?![\u0590-\u05FF])`;

/** A plot or parcel number plus a one-letter suffix, without the geresh: "134א". */
function parcelToken(match: RegExpMatchArray | null): string | null {
  if (!match?.[1]) return null;
  return `${match[1]}${match[2]?.replace(/\s/g, "") ?? ""}`;
}

function meaningfulChars(text: string): number {
  return (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
}

/** Drop the parcel identity from a title note and keep anything else, such as a plot number. */
export function parcelNoteRemainder(note: string): { plot: string | null; rest: string | null } {
  const plot = parcelToken(note.match(new RegExp(String.raw`מגרש\s*(\d+)(\s*[א-ת])?${PARCEL_SUFFIX}`)));
  const rest = note
    .replace(new RegExp(String.raw`גוש\s*\d+${PARCEL_SUFFIX}`, "g"), "")
    .replace(new RegExp(String.raw`תת[-\s]?חלקה\s*\d+${PARCEL_SUFFIX}`, "g"), "")
    .replace(new RegExp(String.raw`(?<!תת[-\s]?)חלקה\s*\d+(?:\s*\/\s*\d+)?${PARCEL_SUFFIX}`, "g"), "")
    .replace(new RegExp(String.raw`מגרש\s*\d+${PARCEL_SUFFIX}`, "g"), "")
    .replace(/[\s,،\-–—:'׳]+/g, " ")
    .trim();
  return { plot, rest: rest && meaningfulChars(rest) >= 3 ? rest : null };
}

/**
 * Endpoint captions are centered on the band. They fit when that does not
 * push them off a narrow track or into each other.
 */
export function rangeEndsFit(bandStart: number, bandEnd: number, low: string, high: string): boolean {
  const track = 300;
  const char = 11.5 * 0.65;
  const lowWidth = low.length * char;
  const highWidth = high.length * char;
  const gap = (bandEnd - bandStart) * track;
  if (bandStart * track < lowWidth / 2) return false;
  if ((1 - bandEnd) * track < highWidth / 2) return false;
  return gap >= (lowWidth + highWidth) / 2 + 8;
}

const NBSP = "\u00A0";

/** Keep a number with כ-, ₪, or מ״ר so the unit does not wrap onto the next line. */
export function glueUnits(text: string): string {
  return text
    .replace(/(\d[\d.,]*)\s+(מ["״׳']?ר)/g, `$1${NBSP}$2`)
    .replace(/\s+(למ["״׳']?ר)/g, `${NBSP}$1`)
    .replace(/(₪)\s+(\d)/g, `$1${NBSP}$2`)
    .replace(/(\d[\d.,]*)\s+(₪)/g, `$1${NBSP}$2`)
    .replace(/(כ-)\s+(\d)/g, `$1${NBSP}$2`);
}

export function genericTitle(input: {
  propertyType: PropertyType;
  typeLabel: string;
  rooms: number | null;
  area: { value: number; kind: "unit" | "plot" } | null;
  city: string | null;
}): string {
  let head: string;
  if (input.propertyType === "apartment" && input.rooms != null) {
    head = `דירת ${formatQuantity(input.rooms)} חד׳`;
  } else if (input.propertyType === "house" && input.rooms != null) {
    head = `בית, ${formatQuantity(input.rooms)} חד׳`;
  } else {
    head = input.typeLabel;
  }
  if (input.area) {
    const unit = input.area.kind === "plot" ? "מ״ר מגרש" : "מ״ר";
    head = `${head}, ${formatQuantity(input.area.value)} ${unit}`;
  }
  return glueUnits(input.city ? `${head} · ${input.city}` : head);
}

/** Street only, without a house number or the city. */
export function streetName(address: string | null): string | null {
  if (!address?.trim()) return null;
  const street = address
    .split(",")[0]
    ?.trim()
    .replace(/\s+\d+(?:\s*[/־-]\s*\d+)?\s*[א-ת]?\s*$/u, "")
    .trim();
  return street || null;
}

/** Street and city, without a trailing house number. */
export function publicAddress(address: string | null, city: string | null): string | null {
  if (!address?.trim()) return city?.trim() || null;
  const parts = address
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return city?.trim() || null;
  const street = parts[0].replace(/\s+\d+(?:\s*[/־-]\s*\d+)?\s*[א-ת]?\s*$/u, "").trim();
  const rest = parts.slice(1);
  if (rest.length === 0 && city && street && !street.includes(city)) rest.push(city);
  const line = [street, ...rest].filter(Boolean).join(", ");
  return line || null;
}

export type PlotOffer = { area: number | null; price: number };

/** Even Yehuda: the notes name two plots, each with its own minimum. */
export function plotOffersFromNotes(notes: readonly string[] | null): PlotOffer[] | null {
  const text = (notes ?? []).join("\n");
  if (!text.includes("מגרש") || !text.includes("₪")) return null;
  const prices = [...text.matchAll(/(\d{1,3}(?:,\d{3})+)(?=\s*₪)/g)].map((match) =>
    Number(match[1].replaceAll(",", "")),
  );
  if (prices.length < 2 || prices.some((price) => !Number.isFinite(price))) return null;
  const areas = [...text.matchAll(/(\d{2,4}(?:,\d{3})?)(?=\s*מ["״]?ר)/g)].map((match) =>
    Number(match[1].replaceAll(",", "")),
  );
  return prices.map((price, index) => ({
    price,
    area: Number.isFinite(areas[index]) ? areas[index] : null,
  }));
}

export function formatPlotOffer(offer: PlotOffer): { label: string; value: string } {
  const price = formatShekel(offer.price);
  if (offer.area == null) return { label: "מחיר מינימום", value: price };
  return { label: `מחיר מינימום, ${formatQuantity(offer.area)} מ״ר`, value: price };
}

/** Jerusalem: the appraisal and the registry disagree, so the floor is not shown. */
export function floorIsAmbiguous(notes: readonly string[] | null): boolean {
  const text = (notes ?? []).join("\n");
  return text.includes("קומה") && text.includes("קרקע") && text.includes("ראשונה");
}

/** Bnei Ayish: size_sqm matches the plot in the title, so it is not built area. */
export function sizeIsPlot(notes: readonly string[] | null): boolean {
  const text = (notes ?? []).join("\n");
  return text.includes("size_sqm") && text.includes("מגרש");
}

export function cleanDocumentName(title: string): string | null {
  const cleaned = title
    .replace(/\.pdf$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || null;
}

const DOCUMENT_WORDS = new Set([
  "אביב",
  "אסופת",
  "בנס",
  "גן",
  "גוש",
  "דף",
  "דירה",
  "דירת",
  "ההצעה",
  "הוראות",
  "הזמנה",
  "היטל",
  "המכרז",
  "המספרים",
  "הנחיות",
  "הסכם",
  "השבחה",
  "הערכת",
  "הצעה",
  "הצעות",
  "הצעת",
  "ורדים",
  "ותקנון",
  "חיפה",
  "חלקה",
  "חוברת",
  "טאבו",
  "טיוטה",
  "טיוטת",
  "טופס",
  "כללית",
  "כינוס",
  "כפר",
  "להציע",
  "ללא",
  "למכרז",
  "למציע",
  "לרכישת",
  "מהיטל",
  "מחיר",
  "מכר",
  "מכרז",
  "ממוזג",
  "מסמך",
  "מסמכי",
  "מספרים",
  "מעודכן",
  "נס",
  "נסח",
  "נכסים",
  "נתניה",
  "סקירה",
  "עסקאות",
  "פנקס",
  "פטור",
  "ציונה",
  "צו",
  "קובץ",
  "קניה",
  "קנייה",
  "ראשלצ",
  "רחובות",
  "רישום",
  "רכישת",
  "רמת",
  "שמאי",
  "שמאות",
  "שומת",
  "תל",
  "תקנון",
  "תשריט",
  "נוסח",
  "והוראות",
  "והסכם",
]);

/** Words that name a kind of document. A following unknown word may be a person's name. */
const DOC_TYPE_WORDS = new Set([
  "דף",
  "הזמנה",
  "המכרז",
  "הסכם",
  "הערכת",
  "הצעה",
  "הצעות",
  "הצעת",
  "ההצעה",
  "חוברת",
  "טאבו",
  "טופס",
  "מכר",
  "מכרז",
  "נסח",
  "צו",
  "שמאי",
  "שמאות",
  "שומה",
  "שומת",
  "תקנון",
  "ותקנון",
  "תשריט",
]);

/** A scan id, `doc` plus digits, `file`/`untitled`, or a name with no Hebrew. */
export function isGenericDocumentName(name: string): boolean {
  const compact = name.replace(/[\s._-]+/g, "");
  if (/^(?:doc|scan|file|untitled|img|image|document)\d*$/i.test(compact)) return true;
  if (!/[\u0590-\u05FF]/.test(name)) return true;
  if (/^[a-f0-9]{8,}$/i.test(compact)) return true;
  const digits = name.replace(/\D/g, "");
  const letters = name.replace(/[^\u0590-\u05FFa-zA-Z]/g, "");
  return digits.length >= 8 && letters.length <= 2;
}

export type DocumentPlace = { street?: string | null; city?: string | null; address?: string | null };

function placeWords(place?: DocumentPlace): Set<string> {
  const text = [place?.street, place?.city, place?.address].filter(Boolean).join(" ");
  const words = text.match(/[\u0590-\u05FF]{2,}/g) ?? [];
  const set = new Set<string>();
  for (const word of words) {
    set.add(word);
    if (word.startsWith("ה") && word.length > 3) set.add(word.slice(1));
    else set.add(`ה${word}`);
  }
  return set;
}

/**
 * Keep a file name that still says what the document is.
 * A generic name, or a personal name after a document-type word, becomes the document type.
 * An appraisal with a surname is shown as שמאות.
 */
export function displayDocumentName(title: string, docTypeHe: string | null, place?: DocumentPlace): string | null {
  const cleaned = cleanDocumentName(title)?.replace(/\s*\(\d+\)\s*$/g, "").trim() || null;
  const typeLabel = docTypeHe?.trim() || null;
  if (!cleaned) return typeLabel;
  if (isGenericDocumentName(cleaned)) return typeLabel;
  const words = cleaned.match(/[\u0590-\u05FF]{2,}/g) ?? [];
  const places = placeWords(place);
  let seenType = false;
  let person = false;
  for (const word of words) {
    if (DOC_TYPE_WORDS.has(word)) {
      seenType = true;
      continue;
    }
    if (seenType && !DOCUMENT_WORDS.has(word) && !places.has(word)) person = true;
  }
  if (!person) return cleaned;
  if (words.some((word) => word === "שמאות" || word === "שמאי" || word === "הערכת" || word === "שומה" || word === "שומת")) {
    return "שמאות";
  }
  return typeLabel;
}

export function yesNo(value: boolean): string {
  return value ? "יש" : "אין";
}

export function violationLabel(value: boolean): string {
  return value ? "יש" : "לא";
}
