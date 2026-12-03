import { occupancyView, sourceLabel, type AppraisalFacts } from "@/lib/appraisal";
import type { Repository } from "@/lib/data/repository";
import { formatDate, formatShekel, formatShortDateTime, formatSqm } from "@/lib/format";
import { propertyTypeLabel } from "@/lib/labels";

/** Property-chat tools plus the site-wide chat tools (lib/site-chat). */
export type EvidenceTool = "get_property" | "get_appraisal_facts" | "get_domain_knowledge" | "search_properties" | "price_check";

export type EvidenceFact = {
  id: string;
  text: string;
  source: string;
  tool: EvidenceTool;
  kind: "fact" | "estimate" | "interpretation" | "missing";
};

const listingSource = "מודעת הכינוס בעמוד הנכס";
const publicSources = "הנתונים הציבוריים הזמינים לסוכן בעמוד הנכס";
const knowledgeSource = "מדריך כונס נדל״ן, סעיף 4 — בדיקות לפני הגשת הצעה";

function listing(id: string, text: string | null, missing: string): EvidenceFact {
  return { id, text: text ?? missing, kind: text === null ? "missing" : "fact", source: listingSource, tool: "get_property" };
}

function booleanValue(value: boolean | null | undefined, positive: string, negative: string) {
  if (value == null) return null;
  return value ? positive : negative;
}

/** Project only typed values; raw listing, document and appraisal text never enter the chat. */
export async function loadEvidence(
  repo: Pick<Repository, "getActiveProperty" | "getAppraisalFacts">,
  propertyId: string,
  now = Date.now(),
): Promise<EvidenceFact[] | null> {
  const property = await repo.getActiveProperty(propertyId);
  if (!property || property.is_archived || property.status !== "active") return null;
  if (property.id !== propertyId) throw new Error("Property evidence scope mismatch");

  const a = await repo.getAppraisalFacts(propertyId);
  if (a && (a.property_id !== propertyId || !a.approved_at)) throw new Error("Invalid public appraisal evidence");

  function appraisal(id: keyof AppraisalFacts, label: string, value: string | null, alias: string = id): EvidenceFact {
    const known = value !== null;
    return {
      id: alias,
      text: known ? label + " — " + value : "אין בנתוני השמאות הציבוריים מידע על " + label + ".",
      kind: known ? "fact" : "missing",
      source: a && known ? sourceLabel(a, id) : publicSources,
      tool: "get_appraisal_facts",
    };
  }

  const parcel = [[property.gush, "גוש"], [property.helka, "חלקה"], [property.sub_helka, "תת־חלקה"]]
    .filter(([value]) => value != null).map(([value, label]) => label + " " + value).join(", ");
  const date = property.auction_at;
  const past = date !== null && Date.parse(date) < now;
  const facts: EvidenceFact[] = [
    listing("city", property.area?.city === property.city && /^[א-ת][א-ת ׳״'"־-]{0,44}$/.test(property.city)
      ? "יישוב — " + property.city : null, "לא ניתן לאמת את שם היישוב מנתוני האזור."),
    listing("property_type", "סוג הנכס — " + propertyTypeLabel(property.property_type), ""),
    listing("parcel", parcel || null, "במודעה אין זיהוי של הגוש או החלקה."),
    listing("rooms", property.rooms == null ? null : "לפי המודעה יש בנכס " + property.rooms + " חדרים.", "מספר החדרים חסר במודעה."),
    listing("size_sqm", property.size_sqm == null ? null : "השטח שפורסם במודעה הוא " + formatSqm(property.size_sqm) + ".", "השטח חסר במודעה."),
    listing("min_price", property.min_price == null ? null : "מחיר המינימום שפורסם הוא " + formatShekel(property.min_price) + ".", "מחיר מינימום לא פורסם במודעה."),
    listing("auction_at", date ? "המועד שפורסם במודעה הוא " + formatShortDateTime(date) + " (שעון ישראל)." + (past ? " המועד הזה כבר עבר." : "") : null, "במודעה חסר מועד המכרז."),
    { id: "submission_deadline", tool: "get_property", kind: "missing", source: publicSources,
      text: "אין בנתונים שדה מאומת נפרד למועד האחרון להגשת הצעות. יש לבדוק את תנאי המכר מול הכונס." },
    { id: "availability", tool: "get_property", kind: "missing", source: publicSources, text: "יש לאמת מול הכונס אם עדיין ניתן להגיש הצעה." },
    { id: "winning_price", tool: "get_property", kind: "missing", source: publicSources, text: "אין בנתונים מחיר זכייה מאומת. מחיר המינימום הוא תנאי להצעה בלבד." },
    { id: "comparables", tool: "get_property", kind: "missing", source: publicSources, text: "עסקאות השוואה אינן זמינות כרגע בצ׳אט הציבורי." },
    listing("law_firm", "משרד הכונס — " + property.law_firm, ""),
    listing("receiver_name", (() => {
      const name = property.receiver?.name?.trim();
      if (!name) return null;
      const labeled = /^עו[״"']?ד\s/u.test(name) ? name : "עו״ד " + name;
      return "שם הכונס — " + labeled;
    })(), "במודעה לא פורסם שם הכונס."),
    listing("lawyer_email", property.lawyer_email ? "אימייל הכונס שפורסם במודעה — " + property.lawyer_email : null, "במודעה לא פורסם אימייל של הכונס."),
    listing("lawyer_phone", property.lawyer_phone ? "טלפון הכונס שפורסם במודעה — " + property.lawyer_phone : null, "במודעה לא פורסם טלפון של הכונס."),
    { id: "how_to_submit", tool: "get_property", kind: "interpretation", source: listingSource,
      text: property.document_url
        ? "במודעה פורסם מסמך מכר. את ההצעה מגישים באמצעות הכונס, לפי פרטי הקשר שפורסמו במודעה, ואחרי עיון במסמכי המכרז."
        : "אין בנתונים הנחיות הגשה מפורטות מעבר לפרטי הקשר שפורסמו. יש לפנות לכונס בפרטים שפורסמו במודעה ולעיין במסמכי המכרז לפני הגשת הצעה." },
    { id: "private_parties", tool: "get_property", kind: "missing", source: publicSources,
      text: "שמות הבעלים או החייבים, מספרי זהות ופרטי קשר פרטיים שלהם אינם מופיעים בנתונים הציבוריים של המודעה." },
    appraisal("appraisal_date", "מועד השומה", a?.appraisal_date ? formatDate(a.appraisal_date) : null),
    appraisal("appraised_value", "שווי לפי השמאות", a?.appraised_value == null ? null : formatShekel(a.appraised_value)),
    appraisal("registered_area_sqm", "השטח הרשום", a?.registered_area_sqm == null ? null : formatSqm(a.registered_area_sqm)),
    appraisal("gross_area_sqm", "השטח ברוטו", a?.gross_area_sqm == null ? null : formatSqm(a.gross_area_sqm)),
    appraisal("rooms", "מספר חדרים לפי השמאות", a?.rooms == null ? null : String(a.rooms), "appraisal_rooms"),
    appraisal("occupancy", "תפוסה במועד השומה", a?.occupancy ? occupancyView(a.occupancy).short : null),
    appraisal("has_building_violations", "חריגות בנייה במועד השומה", booleanValue(a?.has_building_violations, "צוינו חריגות", "צוין שאין חריגות")),
    appraisal("has_mortgage", "משכנתה במועד השומה", booleanValue(a?.has_mortgage, "רשומה משכנתה", "צוין שאין משכנתה")),
    appraisal("has_registry_notes", "הערות רשם במועד השומה", booleanValue(a?.has_registry_notes, "צוינו הערות", "צוין שאין הערות")),
    { id: "checklist", kind: "interpretation", source: knowledgeSource, tool: "get_domain_knowledge",
      text: "לפני הגשת הצעה כדאי לאמת עם הכונס את המועד, סכום הערבות ולוח התשלומים, לעיין בנסח עדכני ובשמאות ולבדוק בביקור בנכס את מצבו ואת התפוסה." },
  ];

  function compare(ad: number | null | undefined, assessed: number | null | undefined, field: "area" | "rooms") {
    if (ad == null || assessed == null || ad === assessed || !a) return;
    const area = field === "area";
    const significant = area ? Math.abs(ad - assessed) > 0.15 * assessed : Math.abs(ad - assessed) >= 1;
    const description = area
      ? "השטח במודעה שונה מהשטח הרשום בשומה. ייתכן שהמדידות מתייחסות לשטחים שונים. לשטח הרשום יש להסתמך על השומה."
      : "מספר החדרים במודעה שונה מהמספר בשומה. לעניין זה השומה היא המקור המועדף.";
    facts.push({
      id: field + "_difference", kind: "interpretation", tool: "get_appraisal_facts",
      text: (significant ? "נמצא פער מהותי. " : "") + description,
      source: listingSource + " · " + sourceLabel(a, area ? "registered_area_sqm" : "rooms"),
    });
  }
  compare(property.size_sqm, a?.registered_area_sqm, "area");
  compare(property.rooms, a?.rooms, "rooms");
  return facts;
}

/** Resolve model selections against this property's catalog before releasing any text. */
export function selectEvidence(facts: readonly EvidenceFact[], ids: readonly string[]): EvidenceFact[] {
  const byId = new Map(facts.map(fact => [fact.id, fact]));
  const selected = new Set(ids);
  for (const id of selected) if (!byId.has(id)) throw new Error("Unknown evidence selection");
  const groups = [
    ["area_difference", "registered_area_sqm", "size_sqm"],
    ["rooms_difference", "appraisal_rooms", "rooms"],
  ];
  for (const [conflict, assessed, advertised] of groups) {
    if (byId.has(conflict) && [conflict, assessed, advertised].some(id => selected.has(id))) {
      for (const id of [assessed, advertised, conflict]) selected.add(id);
    }
  }
  if (selected.has("availability") || selected.has("submission_deadline")) selected.add("auction_at");
  if (selected.has("auction_at")) selected.add("availability");
  if (selected.has("appraised_value") && byId.get("appraisal_date")?.kind === "fact") selected.add("appraisal_date");
  const contact = ["receiver_name", "law_firm", "lawyer_email", "lawyer_phone"];
  if (contact.some(id => selected.has(id)) || selected.has("how_to_submit")) {
    for (const id of contact) {
      if (byId.get(id)?.kind === "fact") selected.add(id);
    }
  }
  return [...selected].map(id => byId.get(id)!);
}
