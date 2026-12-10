import { findingType } from "@/lib/site-chat/findings";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import { normalizeNumber } from "@/lib/property-agent/reply";
import { siteSuggestions } from "@/lib/site-chat/rules";

export const capabilities =
  "אפשר לחפש נכסים לפי עיר, סוג נכס, מספר חדרים ומחיר מינימום, לקבל את כל הפרטים שפורסמו על נכס (כולל מועד הגשת ההצעות, השמאות ופרטי הקשר של הכונס), ולהשוות את מחיר המינימום לשווי השמאות.";

export function smalltalkText(thanks: boolean) {
  return thanks
    ? "בשמחה! אם תרצו, אפשר להמשיך לחפש נכס או לבדוק מחיר של נכס מהרשימה."
    : "שלום! אני הסוכן של האתר, ואני עונה על שאלות על נכסי הכינוס שמפורסמים כאן. " + capabilities;
}

export function identityText(modelOn: boolean) {
  return "אני הסוכן של האתר. אני עונה רק מתוך הנתונים שמפורסמים באתר ולא מנחש. " + capabilities +
    (modelOn ? "" : " כרגע אני עובד במצב בסיסי, אז עדיף לנסח שאלה קצרה, למשל \"דירות בחיפה עד 2 מיליון\".");
}

/** No rule matched and the model is off: say what is missing and offer concrete alternatives, never a bare "לא הבנתי". */
export function basicModeText(cities: readonly string[]) {
  const sample = cities.slice(0, 4).join(", ");
  return "את השאלה הזו אני עוד לא יודע לפענח: הצ׳אט פועל כרגע בלי מודל שפה, ומבין בעיקר חיפושים ובדיקות מחיר. " +
    capabilities + (sample ? ` יש כרגע נכסים למשל ב${sample}.` : "") + " אפשר לנסות אחת מההצעות למטה.";
}

export const priceTargetText =
  "על איזה נכס לבדוק את המחיר? אפשר לבקש קודם רשימה, למשל \"דירות בחיפה\", ואז לשאול \"האם המחיר שלהן טוב?\". אפשר גם לשאול על המחיר בעמוד של נכס מסוים.";

export function emptySearchHint(cities: readonly string[]) {
  const sample = cities.slice(0, 5).join(", ");
  return "אפשר להרחיב את החיפוש: בלי סוג הנכס או מספר החדרים, בעיר אחרת, או לשאול גם על נכסים שהמועד שלהם עבר." +
    (sample ? ` יש כרגע נכסים למשל ב${sample}.` : "");
}

export const suggestionsFor = () => siteSuggestions;

/** Deterministic text from the lead facts, each followed by its [E#] marker. */
export function templateText(facts: readonly EvidenceFact[], lead: readonly string[]) {
  const indices = lead.map(id => facts.findIndex(fact => fact.id === id)).filter(index => index >= 0);
  return indices.map(index => {
    const fact = facts[index]!;
    const prefix = indices.length > 1 ? `- ${findingType(fact)}:: ` : "";
    return `${prefix}${fact.text} [E${index + 1}]`;
  }).join("\n");
}

const markerGroup = /\[(E\d+(?:\s*,\s*E\d+)*)\]/gu;

function digits(text: string) {
  return (text.replace(/[,،]/gu, "").match(/\d+(?:\.\d+)?/gu) ?? []).map(normalizeNumber);
}

/**
 * Free-form writer output check: markers must point at provided evidence, no other brackets,
 * and every number must appear in the tool results. Markers are optional (smalltalk has none).
 */
export function validateSiteText(text: string, facts: readonly EvidenceFact[], extraAllowed = "") {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 2500) return false;
  for (const match of trimmed.matchAll(markerGroup)) {
    for (const ref of match[1]!.split(/\s*,\s*/u)) {
      const index = Number(ref.slice(1));
      if (!Number.isInteger(index) || index < 1 || index > facts.length) return false;
    }
  }
  const prose = trimmed.replace(markerGroup, " ");
  if (/[[\]]/u.test(prose)) return false;
  if (/https?:\/\//iu.test(prose)) return false;
  const allowed = new Set(digits(facts.map(fact => fact.text).join(" ") + " " + extraAllowed));
  return digits(prose).every(value => allowed.has(value));
}
