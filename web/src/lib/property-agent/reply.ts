import type { EvidenceFact } from "@/lib/property-agent/evidence";
import { normalizeQuestion } from "@/lib/property-agent/quick-answer";

export const suggestedQuestions = [
  "מה השטח הרשום?",
  "האם הנכס מאוכלס?",
  "מה השווי לפי השמאות?",
  "מה כדאי לבדוק לפני הגשת הצעה?",
];

const chitchat = /^(?:היי|הי|שלום(?: רב)?|hello|hi|hey|אהלן|יו|בוקר טוב|צהריים טובים|ערב טוב|מה נשמע|מה קורה|תודה(?: רבה| לך)?|thanks|thank you|יאללה|אוקיי|אוקי|ok|okay|סבבה|מעולה|יופי)(?:[\s,!.]+(?:היי|הי|שלום|תודה(?: רבה)?|thanks|יאללה|אוקיי|סבבה|מעולה|יופי))*$/iu;

const identity = /^(?:מי את(?:ה)?|מה את(?:ה)?|תציג(?:י)? את עצמך|מה את(?:ה)? יודע(?:ת)?|מה אפשר לשאול|במה את(?:ה)? (?:יכול|יכולה) לעזור|איך את(?:ה)? עובד(?:ת)?|מה התפקיד שלך)$/iu;

export function isIdentityQuestion(question: string) {
  return identity.test(normalizeQuestion(question));
}

export function isSmalltalk(question: string) {
  return chitchat.test(normalizeQuestion(question));
}

export const identityReply = {
  text: "אני העוזר של כונס נדל״ן. אני עונה על שאלות לגבי הנכס הזה לפי המודעה והשמאות שפורסמו. אפשר לשאול למשל על השטח, על מצב הנכס לפי השמאות, או על פרטי הכונס שפורסמו במודעה.",
};

export function smalltalkReply(question: string) {
  if (isIdentityQuestion(question)) return identityReply;
  const thanks = /תודה|thanks/iu.test(normalizeQuestion(question));
  return {
    text: thanks
      ? "בשמחה. אם תרצו, אפשר להמשיך בשאלה על הנכס הזה."
      : "שלום! אפשר לשאול אותי על הנכס הזה, למשל על השטח, השמאות או התפוסה.",
  };
}

export const unclearReply = {
  text: "אין בנתוני המודעה והשמאות תשובה לשאלה הזו. אפשר לשאול אותי למשל על השטח, על מצב הנכס לפי השמאות, או על פרטי הכונס שפורסמו במודעה.",
};

function ensurePeriod(text: string) {
  const trimmed = text.trim();
  return /[.!?]$/u.test(trimmed) ? trimmed : trimmed + ".";
}

function dashValue(fact: EvidenceFact) {
  const index = fact.text.indexOf(" — ");
  return index === -1 ? null : fact.text.slice(index + 3).trim();
}

export function toNaturalSentence(fact: EvidenceFact) {
  if (fact.kind === "missing") return ensurePeriod(fact.text);
  const value = dashValue(fact);
  switch (fact.id) {
    case "registered_area_sqm":
      return value ? `השטח הרשום של הנכס הוא ${value}.` : ensurePeriod(fact.text);
    case "gross_area_sqm":
      return value ? `השטח ברוטו של הנכס הוא ${value}.` : ensurePeriod(fact.text);
    case "appraised_value":
      return value ? `השווי לפי השמאות הוא ${value}.` : ensurePeriod(fact.text);
    case "appraisal_date":
      return value ? `מועד השומה הוא ${value}.` : ensurePeriod(fact.text);
    case "property_type":
      return value ? `סוג הנכס הוא ${value}.` : ensurePeriod(fact.text);
    case "city":
      return value ? `היישוב הוא ${value}.` : ensurePeriod(fact.text);
    case "parcel":
      return `הנכס רשום ב${fact.text}.`;
    case "appraisal_rooms":
      return value ? `לפי השמאות יש בנכס ${value} חדרים.` : ensurePeriod(fact.text);
    case "occupancy": {
      const state = value || fact.text.replace(/^תפוסה במועד השומה — /, "").trim();
      return state ? `במועד השומה הנכס ${state}.` : ensurePeriod(fact.text);
    }
    case "has_building_violations":
      if (value?.includes("אין חריגות")) return "במועד השומה צוין שאין חריגות בנייה.";
      if (value?.includes("צוינו חריגות")) return "במועד השומה צוינו חריגות בנייה.";
      return ensurePeriod(fact.text);
    case "has_mortgage":
      if (value?.includes("אין משכנתה")) return "במועד השומה צוין שאין משכנתה.";
      if (value?.includes("רשומה משכנתה")) return "במועד השומה רשומה משכנתה על הנכס.";
      return ensurePeriod(fact.text);
    case "has_registry_notes":
      if (value?.includes("אין הערות")) return "במועד השומה צוין שאין הערות רשם.";
      if (value?.includes("צוינו הערות")) return "במועד השומה צוינו הערות רשם.";
      return ensurePeriod(fact.text);
    case "law_firm":
      return value ? `משרד הכונס הוא ${value}.` : ensurePeriod(fact.text);
    case "receiver_name":
      return value ? `כונס הנכסים הוא ${value}.` : ensurePeriod(fact.text);
    case "lawyer_email":
      return value ? `אימייל הכונס שפורסם במודעה הוא ${value}.` : ensurePeriod(fact.text);
    case "lawyer_phone":
      return value ? `טלפון הכונס שפורסם במודעה הוא ${value}.` : ensurePeriod(fact.text);
    default:
      return ensurePeriod(fact.text);
  }
}

const statusIds = ["appraisal_date", "occupancy", "has_building_violations", "has_mortgage", "has_registry_notes"] as const;
const contactIds = ["receiver_name", "law_firm", "lawyer_email", "lawyer_phone"] as const;

function composeContact(facts: EvidenceFact[]) {
  const byId = new Map(facts.map(fact => [fact.id, fact]));
  const name = byId.get("receiver_name");
  const firm = byId.get("law_firm");
  const email = byId.get("lawyer_email");
  const phone = byId.get("lawyer_phone");
  const nameValue = name && name.kind === "fact" ? (dashValue(name) || name.text) : null;
  const firmValue = firm && firm.kind === "fact" ? (dashValue(firm) || firm.text) : null;
  const same = Boolean(nameValue && firmValue && (firmValue.includes(nameValue.replace(/^עו[״"']?ד\s/u, "").trim()) || firmValue === nameValue));
  const who = nameValue && firmValue && !same
    ? `כונס הנכסים הוא ${nameValue}, ממשרד ${firmValue}.`
    : nameValue
      ? `כונס הנכסים הוא ${nameValue}.`
      : firmValue
        ? `משרד הכונס הוא ${firmValue}.`
        : "";
  const parts: string[] = [];
  if (email?.kind === "fact") parts.push(dashValue(email) || email.text);
  if (phone?.kind === "fact") parts.push(dashValue(phone) || phone.text);
  const contact = parts.length ? `פרטי הקשר שפורסמו במודעה: ${parts.join(", ")}.` : "";
  return [who, contact].filter(Boolean).join(" ") || toNaturalSentence(facts[0]!);
}

function composeStatus(facts: EvidenceFact[]) {
  const byId = new Map(facts.map(fact => [fact.id, fact]));
  const date = byId.has("appraisal_date") ? dashValue(byId.get("appraisal_date")!) : null;
  const occupancy = byId.get("occupancy");
  const state = occupancy ? (dashValue(occupancy) || occupancy.text.replace(/^תפוסה במועד השומה — /, "").trim()) : "";
  const opening = date ? `לפי השמאות מיום ${date}, ` : "לפי השמאות, ";
  const lead = state ? `${opening}הנכס ${state}.` : (date ? `לפי השמאות מיום ${date}.` : "");

  const flags: string[] = [];
  const violations = byId.get("has_building_violations");
  const mortgage = byId.get("has_mortgage");
  const notes = byId.get("has_registry_notes");
  const v = violations ? dashValue(violations) ?? violations.text : "";
  const m = mortgage ? dashValue(mortgage) ?? mortgage.text : "";
  const n = notes ? dashValue(notes) ?? notes.text : "";
  if (violations) flags.push(v.includes("אין חריגות") ? "אין חריגות בנייה" : "צוינו חריגות בנייה");
  if (mortgage) flags.push(m.includes("אין משכנתה") ? "אין משכנתה" : "רשומה משכנתה");
  if (notes) flags.push(n.includes("אין הערות") ? "אין הערות רשם" : "צוינו הערות רשם");
  if (!flags.length) return lead || toNaturalSentence(facts[0]!);

  const list = flags.length === 1
    ? flags[0]
    : flags.slice(0, -1).join(", ") + " ו" + flags.at(-1);
  const allClear = flags.every(flag => flag.startsWith("אין "));
  const flagSentence = allClear ? `צוין ש${list}.` : `${list}.`;
  return (lead ? lead + " " : "") + flagSentence;
}

export function composeReplyText(facts: readonly EvidenceFact[], cite: (fact: EvidenceFact) => string = () => "") {
  const used = new Set<string>();
  const parts: string[] = [];
  const status = facts.filter(fact => (statusIds as readonly string[]).includes(fact.id) && fact.kind === "fact");
  if (status.length >= 2) {
    parts.push(composeStatus(status) + status.map(cite).join(""));
    for (const fact of status) used.add(fact.id);
  }
  const contact = facts.filter(fact => (contactIds as readonly string[]).includes(fact.id) && fact.kind === "fact");
  if (contact.length >= 2) {
    parts.push(composeContact(contact) + contact.map(cite).join(""));
    for (const fact of contact) used.add(fact.id);
  }
  const rest = facts.filter(fact => !used.has(fact.id)).map(fact => toNaturalSentence(fact) + cite(fact));
  if (rest.length) parts.push(rest.join(" "));
  return parts.join("\n\n");
}

const markerText = /\[E\d+(?:\s*,\s*E\d+)*\]/gu;

export function normalizeNumber(value: string) {
  return value.replace(/^0+(?=\d)/u, "");
}

function numbersIn(text: string) {
  return new Set((text.replace(markerText, " ").replace(/[,،]/gu, "").match(/\d+(?:\.\d+)?/gu) ?? []).map(normalizeNumber));
}

/** Output check: every number in the prose must appear in the retrieved evidence. */
export function numbersAreGrounded(text: string, facts: readonly EvidenceFact[]) {
  const allowed = numbersIn(facts.map(fact => fact.text).join(" "));
  return [...numbersIn(text)].every(value => allowed.has(value));
}

/** Deterministic prose with [E#] markers numbered by position in `facts`. */
export function renderEvidenceReply(facts: readonly EvidenceFact[]) {
  const label = (fact: EvidenceFact) => ` [E${facts.indexOf(fact) + 1}]`;
  let text = composeReplyText(facts, label);
  if (!numbersAreGrounded(text, facts)) text = facts.map(fact => fact.text + label(fact)).join("\n\n");
  return {text};
}
