import { selectEvidence, type EvidenceFact } from "@/lib/property-agent/evidence";

type Topic = { match: RegExp; ids: string[] };

// Recognize whole questions only. A different address, extra condition, or an
// unsupported comparison must not silently become a claim about this listing.
const topics: Topic[] = [
  { match: /^(?:מה (?:ידוע על הנכס|סוג הנכס)|ספר לי על הנכס|תקציר הנכס)$/, ids: ["property_type", "city", "parcel", "registered_area_sqm", "occupancy", "auction_at"] },
  { match: /^(?:מה(?:ו)? |ומה |כמה )?(?:ה?שטח (?:ה?רשום|בטאבו)|מטרים רשומים)(?: של הנכס| לפי השמאות)?$/, ids: ["registered_area_sqm"] },
  { match: /^(?:ומה |מה(?:ו)? )?(?:ה?שטח )?(?:ה?ברוטו)(?: של הנכס| לפי השמאות)?$/, ids: ["gross_area_sqm"] },
  { match: /^(?:מה(?:ו)? )?ה?שטח (?:שפורסם|במודעה|לפי המודעה)(?: במודעה)?$/, ids: ["size_sqm"] },
  { match: /^(?:מה(?:ו)? )?(?:השווי (?:לפי השמאות|לפי השומה|השמאי)|שווי השומה|שומת הנכס|השווי שנקבע בשומה)$/, ids: ["appraised_value"] },
  { match: /^(?:מה(?:ו)? מועד השומה|מתי נערכה השמאות|מה תאריך השומה)$/, ids: ["appraisal_date"] },
  { match: /^(?:האם )?(?:קיימת תפוסה|הנכס (?:מאוכלס|תפוס|פנוי)|מה מצב התפוסה)(?: בנכס| לפי השמאות)?$/, ids: ["occupancy"] },
  { match: /^(?:האם )?(?:יש|קיימות|צוינו) חריגות בניי?ה(?: בנכס| בשמאות)?$/, ids: ["has_building_violations"] },
  { match: /^(?:האם )?(?:יש|רשומה) משכנת[אה](?: על הנכס)?$/, ids: ["has_mortgage"] },
  { match: /^(?:האם )?יש הערות (?:רשם|בטאבו)$/, ids: ["has_registry_notes"] },
  { match: /^כמה חדרים (?:יש|בנכס)(?: בנכס| לפי (?:המודעה|השמאות))?$/, ids: ["rooms", "appraisal_rooms"] },
  { match: /^(?:מה(?:ם)? |מהו )?(?:הגוש והחלקה|מספר הגוש והחלקה)(?: של הנכס)?$/, ids: ["parcel"] },
  { match: /^(?:מה(?:ו)? )?מחיר (?:ה?מינימום|הפתיחה)(?: שפורסם| במודעה)?$/, ids: ["min_price"] },
  { match: /^(?:מה(?:ו)? מחיר הזכייה(?: הצפוי)?|בכמה יימכר הנכס)$/, ids: ["winning_price"] },
  { match: /^(?:מתי המכרז|מה(?:ו)? מועד המכרז)(?: שפורסם| לפי המודעה)?$/, ids: ["auction_at"] },
  { match: /^(?:מה(?:ו)? (?:ה)?מועד (?:ה)?(?:אחרון ל)?הגשת (?:ה)?הצעות|עד מתי (?:אפשר|ניתן) להגיש הצעה)$/, ids: ["submission_deadline", "auction_at"] },
  { match: /^(?:האם )?(?:(?:עדיין )?(?:אפשר|ניתן) (?:עדיין )?להגיש הצעה|המכרז (?:עדיין )?פתוח)$/, ids: ["availability"] },
  { match: /^(?:האם יש עסקאות (?:דומות|השוואה)(?: באזור| להשוואה)?|מה מחיר השוק באזור)$/, ids: ["comparables"] },
  { match: /^מה (?:כדאי|צריך|חשוב) לבדוק לפני הגשת הצעה$/, ids: ["checklist"] },
  { match: /^(?:מה (?:ה)?פרט(?:יו|ים)? (?:של )?(?:ה?עורך דין|ה?כונס|עורך הדין|העו(?:\"|״)ד)|מי (?:ה?עורך דין|ה?כונס|עורך הדין)|מה(?:ו)? (?:שם|משרד) (?:ה?כונס|עורך הדין)|מה(?:ו)? (?:ה)?(?:טלפון|אימייל|מייל|דוא"?ל) (?:של )?(?:ה?כונס|עורך הדין|העו(?:\"|״)ד))$/, ids: ["receiver_name", "law_firm", "lawyer_email", "lawyer_phone"] },
  { match: /^(?:איך (?:אפשר |ניתן )?מגישים (?:הצעה|את ההצעה)|כיצד (?:אפשר )?להגיש הצעה|איך מגישים הצעה)$/, ids: ["how_to_submit", "receiver_name", "law_firm", "lawyer_email", "lawyer_phone"] },
  { match: /^(?:מי (?:ה?בעלים|ה?חייב|החייבים)|מה(?:ו)? (?:שם|טלפון|אימייל) (?:ה?בעלים|ה?חייב))$/, ids: ["private_parties"] },
];

export function normalizeQuestion(text: string) {
  return text.normalize("NFKC").replace(/[\u0591-\u05c7]/gu, "").trim().replace(/[?!.؟]+$/u, "").replace(/\s+/gu, " ");
}

export function answerKnownQuestion(question: string, previousQuestions: readonly string[], facts: readonly EvidenceFact[]): EvidenceFact[] | undefined {
  let normalized = normalizeQuestion(question).replace(/^ו/u, "");
  if (/^(?:מה המקור|ומה המקור|מאיזה עמוד|מה המקור לכך|מאיפה המידע)$/u.test(normalized)) {
    normalized = normalizeQuestion(previousQuestions.at(-1) ?? "");
  }
  if (/^(?:אילו פרטים עדיין חסרים|איזה מידע חסר|מה חסר)(?: על הנכס)?$/u.test(normalized)) {
    return selectEvidence(facts, facts.filter(fact => fact.kind === "missing").map(fact => fact.id));
  }
  const topic = topics.find(topic => topic.match.test(normalized));
  return topic && selectEvidence(facts, topic.ids);
}
