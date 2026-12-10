import { sourceHref } from "@/lib/site-chat/findings";
import {
  apartmentPills,
  aspectsLabel,
  buildingPills,
  floorLabel,
  legalChecks,
  occupancyView,
  type AppraisalFacts,
} from "@/lib/appraisal";
import { formatDate, formatShekel, formatShortDateTime, formatSqm } from "@/lib/format";
import { propertyTypeLabel } from "@/lib/labels";
import { chipLabel } from "@/lib/property-agent/citations";
import type { EvidenceRef } from "@/lib/property-agent/chat-types";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import { looksPrivate, redactPrivateParties, type AllowedContact } from "@/lib/property-agent/redact";
import type { PropertyDetail } from "@/lib/data/repository";

export type ContextSection = {
  id: string;
  title: string;
  chip: string;
  source: string;
  text: string;
  kind: EvidenceFact["kind"];
  tool: EvidenceFact["tool"];
};

export type DocumentExcerpt = {
  id: string;
  docType: string;
  text: string;
};

export const maxContextChars = 12_000;

/** Conservative overestimate for mixed Hebrew/English (chars per token). */
export function estimateTokens(text: string) {
  const chars = [...text].length;
  return Math.ceil(chars / 2.2);
}

export type PackedContext = {
  sections: ContextSection[];
  chars: number;
  tokens: number;
};

export function packContext(sections: ContextSection[], budget = maxContextChars): PackedContext {
  const packed: ContextSection[] = [];
  let used = 0;
  for (const section of sections) {
    const text = section.text.trim();
    if (!text) continue;
    const remaining = budget - used;
    if (remaining < 80) break;
    const clipped = text.length <= remaining ? text : text.slice(0, Math.max(0, remaining - 20)).trimEnd() + "…";
    packed.push({ ...section, text: clipped });
    used += clipped.length;
  }
  const body = packed.map(section => section.text).join("\n");
  return { sections: packed, chars: used, tokens: estimateTokens(body) };
}

export function contextBlock(sections: readonly ContextSection[]) {
  return sections.map((section, index) => `[E${index + 1}] ${section.title} (${section.chip}):\n${section.text}`).join("\n\n");
}

export function sectionsToRefs(sections: readonly ContextSection[], propertyIds: readonly string[] = []): EvidenceRef[] {
  return sections.map((section, index) => ({
    ref: `E${index + 1}`,
    href: sourceHref(section, propertyIds),
    chip: section.chip,
    id: section.id,
    text: section.text,
    source: section.source,
    kind: section.kind,
    tool: section.tool,
  }));
}

const listingSource = "מודעת הכינוס בעמוד הנכס";
const publicSources = "הנתונים הציבוריים הזמינים לסוכן בעמוד הנכס";
const knowledgeSource = "מדריך כונס נדל״ן, סעיף 4 — בדיקות לפני הגשת הצעה";
const docTypeLabel: Record<string, string> = {
  appraisal: "שמאות",
  registry_extract: "נסח טאבו",
  floor_plan: "תוכנית",
  rights_calc: "חישוב זכויות",
  areas_table: "טבלת שטחים",
  other: "מסמך",
};

function allowedContact(property: PropertyDetail): AllowedContact {
  return {
    emails: property.lawyer_email ? [property.lawyer_email] : [],
    phones: property.lawyer_phone ? [property.lawyer_phone] : [],
  };
}

function receiverName(property: PropertyDetail) {
  const name = property.receiver?.name?.trim();
  if (!name) return null;
  return /^עו[״"']?ד\s/u.test(name) ? name : `עו״ד ${name}`;
}

function line(label: string, value: string | null | undefined) {
  return value ? `${label}: ${value}` : null;
}

/** Build ordered context sections for the writer, with private-party details redacted. */
export function buildContext(input: {
  property: PropertyDetail;
  appraisal: AppraisalFacts | null;
  excerpts?: readonly DocumentExcerpt[];
  now?: number;
}): ContextSection[] {
  const { property, appraisal, excerpts = [], now = Date.now() } = input;
  const allowed = allowedContact(property);
  const redact = (text: string) => redactPrivateParties(text, allowed);
  const sections: ContextSection[] = [];

  const date = property.auction_at;
  const past = date !== null && Date.parse(date) < now;
  const parcel = [[property.gush, "גוש"], [property.helka, "חלקה"], [property.sub_helka, "תת־חלקה"]]
    .filter(([value]) => value != null).map(([value, label]) => `${label} ${value}`).join(", ");
  const city = property.area?.city === property.city && /^[א-ת][א-ת ׳״'"־-]{0,44}$/.test(property.city)
    ? property.city : null;
  const listingLines = [
    line("סוג הנכס", propertyTypeLabel(property.property_type)),
    line("יישוב", city),
    line("גוש וחלקה", parcel || null),
    line("חדרים במודעה", property.rooms == null ? null : String(property.rooms)),
    line("שטח במודעה", property.size_sqm == null ? null : formatSqm(property.size_sqm)),
    line("מחיר מינימום", property.min_price == null ? null : formatShekel(property.min_price)),
    date
      ? `מועד המכרז שפורסם במודעה: ${formatShortDateTime(date)} (שעון ישראל)${past ? ". המועד הזה כבר עבר" : ""}`
      : "מועד המכרז חסר במודעה",
    "אין בנתונים שדה מאומת נפרד למועד האחרון להגשת הצעות; יש לבדוק את תנאי המכר מול הכונס.",
    "יש לאמת מול הכונס אם עדיין ניתן להגיש הצעה.",
  ].filter((item): item is string => Boolean(item));
  sections.push({
    id: "listing",
    title: "המודעה",
    chip: "מודעת הכינוס",
    source: listingSource,
    kind: "fact",
    tool: "get_property",
    text: listingLines.join("\n"),
  });

  const lawyer = receiverName(property);
  const contactLines = [
    line("משרד הכונס", property.law_firm),
    line("שם הכונס", lawyer),
    line("אימייל שפורסם במודעה", property.lawyer_email),
    line("טלפון שפורסם במודעה", property.lawyer_phone),
    property.document_url
      ? "במודעה פורסם מסמך מכר. את ההצעה מגישים באמצעות הכונס, לפי פרטי הקשר שפורסמו, ואחרי עיון במסמכי המכרז."
      : "אין בנתונים הנחיות הגשה מפורטות מעבר לפרטי הקשר שפורסמו. יש לפנות לכונס בפרטים שפורסמו במודעה ולעיין במסמכי המכרז לפני הגשת הצעה.",
    "שמות הבעלים או החייבים, מספרי זהות ופרטי קשר פרטיים שלהם אינם מופיעים בנתונים הציבוריים של המודעה.",
  ].filter((item): item is string => Boolean(item));
  sections.push({
    id: "contact",
    title: "כונס הנכסים ופרטי קשר",
    chip: "מודעת הכינוס",
    source: listingSource,
    kind: "fact",
    tool: "get_property",
    text: contactLines.join("\n"),
  });

  if (appraisal) {
    const typed: string[] = [];
    const push = (label: string, value: string | null, column?: string) => {
      const page = column ? appraisal.field_sources[column] : undefined;
      const suffix = page ? ` (עמ׳ ${page})` : "";
      typed.push(value ? `${label}: ${value}${suffix}` : `${label}: לא צוין בשמאות הציבורית`);
    };
    push("מועד השומה", appraisal.appraisal_date ? formatDate(appraisal.appraisal_date) : null, "appraisal_date");
    push("שווי לפי השמאות", appraisal.appraised_value == null ? null : formatShekel(appraisal.appraised_value), "appraised_value");
    push("השטח הרשום", appraisal.registered_area_sqm == null ? null : formatSqm(appraisal.registered_area_sqm), "registered_area_sqm");
    push("השטח ברוטו", appraisal.gross_area_sqm == null ? null : formatSqm(appraisal.gross_area_sqm), "gross_area_sqm");
    push("מספר חדרים", appraisal.rooms == null ? null : String(appraisal.rooms), "rooms");
    push("תפוסה במועד השומה", appraisal.occupancy ? occupancyView(appraisal.occupancy).short : null, "occupancy");
    push("קומה", floorLabel(appraisal.floor, appraisal.building_floors), "floor");
    for (const pill of apartmentPills(appraisal)) typed.push(pill);
    for (const pill of buildingPills(appraisal)) typed.push(pill);
    const directions = aspectsLabel(appraisal.aspects);
    if (directions && !typed.some(line => line.includes(directions))) typed.push(`כיווני אוויר: ${directions}`);
    for (const check of legalChecks(appraisal)) {
      if (check.status === "unknown") continue;
      typed.push(check.label);
    }
    const pages = [...new Set(Object.values(appraisal.field_sources))].sort((a, b) => a - b);
    const appraisalSource = pages.length ? `לפי השמאות, עמ׳ ${pages.join(", ")}` : "לפי השמאות";
    sections.push({
      id: "appraisal",
      title: "נתוני השמאות (שדות מאושרים)",
      chip: chipLabel(appraisalSource),
      source: appraisalSource,
      kind: "fact",
      tool: "get_appraisal_facts",
      text: typed.join("\n"),
    });

    const extras = appraisal.extras.filter(item => !looksPrivate(item.label) && !looksPrivate(item.value));
    if (extras.length) {
      const extraText = extras.map((item) => {
        const page = item.page ? ` (עמ׳ ${item.page})` : "";
        const group = item.group ? `${item.group} — ` : "";
        return redact(`${group}${item.label}: ${item.value}${page}`);
      }).join("\n");
      if (extraText.trim()) {
        sections.push({
          id: "appraisal_extras",
          title: "פרטים נוספים מהשמאות",
          chip: "שמאות",
          source: "לפי השמאות",
          kind: "fact",
          tool: "get_appraisal_facts",
          text: extraText,
        });
      }
    }

    const checks = appraisal.checks.filter(item => item.status !== "unknown" && !looksPrivate(item.label));
    if (checks.length) {
      const statusLabel = { yes: "כן", no: "לא", unknown: "לא צוין" } as const;
      sections.push({
        id: "appraisal_checks",
        title: "בדיקות מהשמאות",
        chip: "שמאות",
        source: "לפי השמאות",
        kind: "fact",
        tool: "get_appraisal_facts",
        text: checks.map(item => `${item.label}: ${statusLabel[item.status]}${item.page ? ` (עמ׳ ${item.page})` : ""}`).join("\n"),
      });
    }
  } else {
    sections.push({
      id: "appraisal",
      title: "נתוני השמאות",
      chip: "נתונים ציבוריים",
      source: publicSources,
      kind: "missing",
      tool: "get_appraisal_facts",
      text: "אין בנתונים הציבוריים שמאות מאושרת לנכס הזה.",
    });
  }

  sections.push({
    id: "checklist",
    title: "הנחיות כלליות לפני הגשת הצעה",
    chip: "מדריך כונס",
    source: knowledgeSource,
    kind: "interpretation",
    tool: "get_domain_knowledge",
    text: "לפני הגשת הצעה כדאי לאמת עם הכונס את המועד, סכום הערבות ולוח התשלומים, לעיין בנסח עדכני ובשמאות ולבדוק בביקור בנכס את מצבו ואת התפוסה. זו הנחיה כללית, לא עובדה ייחודית על הנכס.",
  });

  for (const excerpt of excerpts) {
    const label = docTypeLabel[excerpt.docType] ?? docTypeLabel.other;
    const text = redact(excerpt.text).trim();
    if (!text) continue;
    sections.push({
      id: `document:${excerpt.id}`,
      title: `קטע מ${label}`,
      chip: label,
      source: label,
      kind: "fact",
      tool: "get_appraisal_facts",
      text,
    });
  }

  return sections;
}
