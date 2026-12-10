import {
  aspectsLabel, buildingPositionLabels, finishLevelLabels, occupancyView, sourceLabel, type AppraisalFacts,
} from "@/lib/appraisal";
import type { PropertyListItem } from "@/lib/data/repository";
import { formatDate, formatShekel, formatShortDateTime, formatSqm } from "@/lib/format";
import { propertyTypeLabel } from "@/lib/labels";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import { deadlineState, inventorySource } from "@/lib/site-chat/inventory";

/**
 * Full public records. Design (Or, 03/12/2026): give the model the whole public record and let it answer
 * freely, then validate numbers and citations. "Public" = what the listing page already shows, including
 * the receiver's law firm and contact. Never: receiver_id, dedup_key, normalized_address, legacy
 * market_comparison / avg_price_per_sqm / recommended_bid, raw documents.
 */
export function listingRecordText(property: PropertyListItem, now = Date.now()) {
  const state = deadlineState(property, now);
  const deadline = !property.auction_at
    ? "טרם פורסם מועד להגשת הצעות"
    : state === "passed"
      ? `מועד הגשת ההצעות (${formatShortDateTime(property.auction_at)}) כבר עבר`
      : `מועד הגשת ההצעות ${formatShortDateTime(property.auction_at)}, עדיין פתוח` +
        (property.days_to_auction != null ? ` (נותרו ${property.days_to_auction} ימים)` : "");
  const parcel = [[property.gush, "גוש"], [property.helka, "חלקה"], [property.sub_helka, "תת־חלקה"]]
    .filter(([value]) => value != null).map(([value, label]) => `${label} ${value}`).join(" ");
  const contact = [property.lawyer_phone && `טלפון ${property.lawyer_phone}`, property.lawyer_email && `מייל ${property.lawyer_email}`]
    .filter(Boolean).join(", ");
  const parts = [
    `${property.name ?? property.address}: ${propertyTypeLabel(property.property_type)} ב${property.address}, ${property.city.trim()}`,
    property.area?.neighborhood ? `שכונה ${property.area.neighborhood}` : "",
    property.rooms != null ? `${property.rooms} חדרים` : "מספר חדרים לא פורסם",
    property.size_sqm != null ? `שטח לפי המודעה ${formatSqm(property.size_sqm)}` : "שטח לא פורסם",
    property.min_price != null ? `מחיר מינימום ${formatShekel(property.min_price)}` : "מחיר מינימום לא פורסם",
    deadline,
    parcel,
    property.law_firm ? `מטפל בכינוס: ${property.law_firm}` : "",
    contact ? `פרטי קשר שפורסמו: ${contact}` : "",
    property.photo_count ? `${property.photo_count} תמונות בעמוד הנכס` : "",
  ].filter(Boolean);
  return parts.join("; ") + ".";
}

export function listingFact(property: PropertyListItem, now = Date.now()): EvidenceFact {
  return { id: `listing:${property.id}`, tool: "search_properties", kind: "fact", source: inventorySource, text: listingRecordText(property, now) };
}

function yesNo(value: boolean | null, yes: string, no: string) {
  return value == null ? null : value ? yes : no;
}

/** Every typed appraisal field that has a value, one fact per field so each chip carries its page. */
export function appraisalRecordFacts(property: PropertyListItem, a: AppraisalFacts | null): EvidenceFact[] {
  const name = property.name ?? property.address;
  const prefix = `appraisal:${property.id}`;
  if (!a || !a.approved_at || a.property_id !== property.id) {
    return [{ id: `${prefix}:none`, tool: "get_appraisal_facts", kind: "missing", source: "הנתונים הציבוריים באתר",
      text: `ל${name} אין עדיין נתוני שמאות מאושרים באתר.` }];
  }
  const rows: Array<[string, string, string | null]> = [
    ["appraisal_date", "מועד השומה", a.appraisal_date ? formatDate(a.appraisal_date) : null],
    ["appraised_value", "שווי", a.appraised_value != null ? formatShekel(a.appraised_value) : null],
    ["occupancy", "תפוסה", a.occupancy ? occupancyView(a.occupancy).long : null],
    ["registered_area_sqm", "שטח רשום", a.registered_area_sqm != null ? formatSqm(a.registered_area_sqm) : null],
    ["gross_area_sqm", "שטח ברוטו", a.gross_area_sqm != null ? formatSqm(a.gross_area_sqm) : null],
    ["rooms", "חדרים", a.rooms != null ? String(a.rooms) : null],
    ["floor", "קומה", a.floor != null ? String(a.floor) + (a.building_floors != null ? ` מתוך ${a.building_floors}` : "") : null],
    ["building_units", "יחידות בבניין", a.building_units != null ? String(a.building_units) : null],
    ["aspects", "כיווני אוויר", aspectsLabel(a.aspects)],
    ["building_position", "מיקום בבניין", a.building_position ? buildingPositionLabels[a.building_position] : null],
    ["finish_level", "רמת גמר", a.finish_level ? finishLevelLabels[a.finish_level] : null],
    ["parking_spaces", "חניות", a.parking_spaces != null ? String(a.parking_spaces) : null],
    ["storage_area_sqm", "מחסן", a.storage_area_sqm != null ? formatSqm(a.storage_area_sqm) : null],
    ["year_built", "שנת בנייה", a.year_built != null ? String(a.year_built) : null],
    ["has_elevator", "מעלית", yesNo(a.has_elevator, "יש", "אין")],
    ["has_mortgage", "משכנתה", yesNo(a.has_mortgage, "רשומה משכנתה", "אין משכנתה")],
    ["has_registry_notes", "הערות רשם", yesNo(a.has_registry_notes, "יש הערות", "אין הערות")],
    ["has_building_violations", "חריגות בנייה", yesNo(a.has_building_violations, "צוינו חריגות", "אין חריגות")],
    ["completion_certificate_year", "טופס 4 / תעודת גמר", a.completion_certificate_year != null ? String(a.completion_certificate_year) : null],
  ];
  const facts: EvidenceFact[] = rows.filter(([, , value]) => value !== null).map(([column, label, value]) => ({
    id: `${prefix}:${column}`, tool: "get_appraisal_facts", kind: "fact", source: sourceLabel(a, column),
    text: `${name}, לפי השמאות — ${label}: ${value}.`,
  }));
  for (const check of a.checks.slice(0, 30)) {
    const status = check.status === "yes" ? "כן" : check.status === "no" ? "לא" : "לא ידוע";
    facts.push({ id: `${prefix}:check:${facts.length}`, tool: "get_appraisal_facts", kind: check.status === "unknown" ? "missing" : "fact",
      source: check.page ? `לפי השמאות, עמ׳ ${check.page}` : "לפי השמאות", text: `${name} — ${check.label}: ${status}.` });
  }
  for (const extra of a.extras.slice(0, 30)) {
    facts.push({ id: `${prefix}:extra:${facts.length}`, tool: "get_appraisal_facts", kind: "fact",
      source: extra.page ? `לפי השמאות, עמ׳ ${extra.page}` : "לפי השמאות", text: `${name} — ${extra.label}: ${extra.value.slice(0, 300)}.` });
  }
  return facts;
}

/** Published receiver contact for one listing, as on the listing page. */
export function contactFact(property: PropertyListItem): EvidenceFact {
  const name = property.name ?? `${property.address}, ${property.city.trim()}`;
  const channels = [property.lawyer_phone && `בטלפון ${property.lawyer_phone}`, property.lawyer_email && `במייל ${property.lawyer_email}`].filter(Boolean);
  return {
    id: `contact:${property.id}`, tool: "get_property", kind: channels.length ? "fact" : "missing", source: inventorySource,
    text: channels.length
      ? `על ${name} אפשר לפנות ל${property.law_firm || "משרד הכונס"} ${channels.join(" או ")}.`
      : `למודעה של ${name} לא פורסמו פרטי קשר.`,
  };
}
