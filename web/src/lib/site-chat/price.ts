import { sourceLabel, type AppraisalFacts } from "@/lib/appraisal";
import type { PropertyListItem } from "@/lib/data/repository";
import { formatDate, formatShekel } from "@/lib/format";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import { inventorySource } from "@/lib/site-chat/inventory";

/** Fewer similar listings than this and the chat gives no per-sqm comparison (Or, 03/12/2026). */
export const minSimilar = 5;

export type SimilarStats = { n: number; medianPerSqm: number | null; thisPerSqm: number | null };

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** Same type and city, rooms within one, listing area within 25%. Listing prices only, never deals. */
export function similarListings(target: PropertyListItem, listings: readonly PropertyListItem[]): SimilarStats {
  const size = target.size_sqm;
  const thisPerSqm = size && target.min_price ? Math.round(target.min_price / size) : null;
  if (!size) return { n: 0, medianPerSqm: null, thisPerSqm };
  const peers = listings.filter(other => {
    if (other.id === target.id || other.status !== "active" || other.is_archived) return false;
    if (other.property_type !== target.property_type || other.city.trim() !== target.city.trim()) return false;
    if (!other.min_price || !other.size_sqm) return false;
    if (Math.abs(other.size_sqm - size) > 0.25 * size) return false;
    if (target.rooms != null && other.rooms != null && Math.abs(other.rooms - target.rooms) > 1) return false;
    return true;
  });
  const perSqm = peers.map(other => other.min_price! / other.size_sqm!);
  return { n: peers.length, medianPerSqm: peers.length >= minSimilar ? Math.round(median(perSqm)) : null, thisPerSqm };
}

export const priceCaveat: EvidenceFact = {
  id: "price_caveat", tool: "price_check", kind: "interpretation", source: "מדריך כונס נדל״ן",
  text: "מחיר המינימום בהליך כינוס הוא רף להגשת הצעה ולא מחיר הסגירה, והשמאות משקפת את המצב במועד שבו נערכה. זו בדיקה ראשונית ולא הערכת שווי או ייעוץ.",
};

export const marketDataPending: EvidenceFact = {
  id: "market_pending", tool: "price_check", kind: "missing", source: "הנתונים הזמינים לצ׳אט",
  text: "הערכת מחיר לפי עסקאות באזור (לפי גודל וחדרים) עדיין לא זמינה בצ׳אט.",
};

/** Min price vs appraisal and, only with enough peers, per-sqm vs similar listings on the site. */
export function priceFacts(
  target: PropertyListItem,
  appraisal: AppraisalFacts | null,
  listings: readonly PropertyListItem[],
): EvidenceFact[] {
  const name = target.name ?? `${target.address}, ${target.city.trim()}`;
  const prefix = `price:${target.id}`;
  const facts: EvidenceFact[] = [];
  const approvedValue = appraisal?.approved_at && appraisal.property_id === target.id ? appraisal.appraised_value : null;
  if (target.min_price === null) {
    facts.push({ id: `${prefix}:min`, tool: "price_check", kind: "missing", source: inventorySource,
      text: `ל${name} לא פורסם מחיר מינימום, ולכן אי אפשר להשוות אותו לשמאות.` });
    if (appraisal && approvedValue) {
      const date = appraisal.appraisal_date ? ` מיום ${formatDate(appraisal.appraisal_date)}` : "";
      facts.push({ id: `${prefix}:appraisal`, tool: "price_check", kind: "fact", source: sourceLabel(appraisal, "appraised_value"),
        text: `לפי השמאות${date} השווי של ${name} הוא ${formatShekel(approvedValue)}. כדאי לברר מול הכונס מה מחיר המינימום.` });
    }
    return facts;
  }
  facts.push({ id: `${prefix}:min`, tool: "price_check", kind: "fact", source: inventorySource,
    text: `מחיר המינימום של ${name} הוא ${formatShekel(target.min_price)}.` });
  const value = approvedValue;
  if (appraisal && value) {
    const pct = Math.round((target.min_price / value) * 100);
    const date = appraisal.appraisal_date ? ` מיום ${formatDate(appraisal.appraisal_date)}` : "";
    const relation = pct < 100 ? `נמוך ב-${100 - pct}% מהשווי` : pct > 100 ? `גבוה ב-${pct - 100}% מהשווי` : "שווה לשווי";
    facts.push({ id: `${prefix}:appraisal`, tool: "price_check", kind: "fact", source: sourceLabel(appraisal, "appraised_value"),
      text: `לפי השמאות${date} השווי של ${name} הוא ${formatShekel(value)}, ומחיר המינימום ${relation} (${pct}% מהשווי).` });
  } else {
    facts.push({ id: `${prefix}:appraisal`, tool: "price_check", kind: "missing", source: "הנתונים הציבוריים באתר",
      text: `ל${name} אין שווי שמאות ציבורי להשוואה.` });
  }
  const similar = similarListings(target, listings);
  if (similar.medianPerSqm !== null && similar.thisPerSqm !== null) {
    const diff = Math.round(((similar.thisPerSqm - similar.medianPerSqm) / similar.medianPerSqm) * 100);
    const relation = diff < 0 ? `נמוך ב-${-diff}% מהחציון` : diff > 0 ? `גבוה ב-${diff}% מהחציון` : "שווה לחציון";
    facts.push({ id: `${prefix}:similar`, tool: "price_check", kind: "estimate", source: inventorySource,
      text: `מחיר המינימום למ״ר של ${name} הוא ${formatShekel(similar.thisPerSqm)}, ${relation} של ${formatShekel(similar.medianPerSqm)} למ״ר ב-${similar.n} נכסים דומים באתר (אותו סוג ועיר, שטח וחדרים דומים).` });
  } else {
    facts.push({ id: `${prefix}:similar`, tool: "price_check", kind: "missing", source: inventorySource,
      text: `אין באתר מספיק נכסים דומים ל${name} (נדרשים לפחות ${minSimilar}) כדי להשוות מחיר למ״ר.` });
  }
  return facts;
}
