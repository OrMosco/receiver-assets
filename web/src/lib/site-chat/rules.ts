import { normalizeQuestion } from "@/lib/property-agent/quick-answer";
import { typeWords, type SearchFilters } from "@/lib/site-chat/inventory";
import type { PropertyType } from "@/lib/types";

/** Opening pills. Each one is answered by a rule, so it never needs the model. */
export const siteSuggestions = [
  "אילו נכסים פתוחים להגשה עכשיו?",
  "מה הדירות הזולות ביותר באתר?",
  "האם המחיר של הדירות הזולות טוב?",
  "אילו נכסים כבר עבר המועד שלהם?",
];

/** Opening pills shown when the chat is opened about one listing. Each must be answered by rules
 *  when previousIds contains that listing (verified by rules.test.ts). They contain a reference
 *  word (שלו / הזה) so routeByRules treats them as follow-ups. */
export const subjectSuggestions = [
  "האם המחיר שלו טוב?",
  "מה הפרטים המלאים על הנכס הזה?",
  "איך ליצור קשר עם הכונס של הנכס הזה?",
] as const;

export type RuleAction =
  | { kind: "smalltalk"; thanks: boolean }
  | { kind: "identity" }
  | { kind: "search"; filters: SearchFilters; price: boolean }
  | { kind: "price_previous"; ids: string[] }
  | { kind: "details_previous"; ids: string[]; focus: "all" | "contact" }
  | { kind: "price_unknown_target" };

const greeting = /^(?:היי|הי|שלום(?: רב)?|hello|hi|hey|אהלן|יו|בוקר טוב|צהריים טובים|ערב טוב|מה נשמע|מה קורה|מה שלומך|תודה(?: רבה| לך)?|thanks|thank you|יאללה|אוקיי|אוקי|ok|okay|סבבה|מעולה|יופי|אחלה)(?:[\s,!.]+(?:היי|הי|שלום|תודה(?: רבה)?|thanks|יאללה|אוקיי|סבבה|מעולה|יופי|אחלה|מה נשמע|מה קורה))*$/iu;
const identity = /(?:^|\s)(?:מי אתה|מי את|מה אתה|מה את|מה אתה יודע|מה אפשר לשאול|מה אתה יכול|במה אתה יכול|איך אתה עובד|איך זה עובד|עזרה|help)(?:\s|$|\?)/iu;

const pricePattern = /(?:מחיר|מחירים|המחיר|המחירים)[^?]*(?:טוב|טובים|הוגן|סביר|משתלם|גבוה|נמוך|שווה)|(?:שווה|משתלם|כדאי)\s+(?:לקנות|את המחיר|את זה|להגיש)|האם\s.*(?:זול|יקר|משתלם)|(?:מול|לעומת|ביחס ל)\s?ה?שמאות|מחיר טוב|עסקה טובה/u;
const passedPattern = /(?:^|\s)(?:עבר|עברו|הסתיים|הסתיימו|נסגר|נסגרו|פג)(?:\s|$)|ש?המועד (?:שלהם |שלו )?(?:כבר )?עבר/u;
const anyPattern = /כולל (?:כאלה |נכסים )?ש(?:ה?מועד|עבר)|כל המועדים|גם (?:כאלה )?ש(?:ה?מועד )?עבר/u;
const listingPattern = /נכס|נכסים|דיר|בית|בתים|וילה|מגרש|קרקע|מסחרי|חנות|משרד|פנוי|פתוח|זמין|להגשה/u;
const followUp = /(?:שלהם|שלה|שלו|האלה|האלו|הללו|הזה|הזאת|הזו|הראשון|הראשונה|השני|השנייה|השלישי|השלישית|אותם|אותו|הם|הן)(?:\s|$|\?|[.,!])/u;
const detailsPattern = /פרטים|ספר(?:י)? לי|עוד על|מידע על|טלפון|מייל|ליצור קשר|פרטי קשר|עו["״]?ד|עורך ה?דין|כונס|מאוכלס|תפוסה|שמאות|שומה|גוש|חלקה|חדרים יש|כמה מ["״]?ר|שטח/u;

const ordinals: Array<[RegExp, number]> = [[/הראשו(?:ן|נה)/u, 0], [/השני(?:יה|ה)?(?:\s|$|\?)/u, 1], [/השלישי(?:ת)?/u, 2]];

const cityAliases: Array<[RegExp, string]> = [
  [/(?:^|\s)[בלמ]?(?:ת["״׳']?א|תל[- ]?אביב|תלאביב)(?:\s|$|[?.,!])/u, "תל אביב"],
  [/(?:^|\s)[בלמ]?(?:פ["״]?ת|פתח[- ]תקו(?:ו)?ה)(?:\s|$|[?.,!])/u, "פתח תקו"],
  [/(?:^|\s)[בלמ]?(?:ראשל["״]?צ|ראשון לציון)(?:\s|$|[?.,!])/u, "ראשון לציון"],
  [/(?:^|\s)[בלמ]?(?:ב["״]?ש|באר[- ]שבע)(?:\s|$|[?.,!])/u, "באר שבע"],
  [/(?:^|\s)[בלמ]?(?:ירושלים|י-ם)(?:\s|$|[?.,!])/u, "ירושלים"],
];

export function normalizePlace(text: string) {
  return text.replace(/[-־–"״'׳]/gu, " ").replace(/\s+/gu, " ").trim();
}

/** Cities from the live inventory named in the question (with common short forms). */
export function matchCities(question: string, cities: readonly string[]) {
  const q = " " + normalizePlace(question) + " ";
  const found = new Set<string>();
  for (const city of cities) {
    const plain = normalizePlace(city);
    const forms = [plain, plain.replace(/ יפו$/u, "")].filter(form => form.length >= 2);
    if (forms.some(form => new RegExp(`[\\sבלמו]${form.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}(?:\\s|$|[?.,!])`, "u").test(q))) found.add(city);
  }
  for (const [pattern, stem] of cityAliases) {
    if (!pattern.test(question)) continue;
    for (const city of cities) if (normalizePlace(city).includes(stem)) found.add(city);
  }
  return [...found];
}

function number(raw: string) {
  return Number(raw.replace(/[,]/gu, ""));
}

function parseMoney(q: string) {
  const match = q.match(/עד\s*(?:₪\s*)?(\d[\d,]*(?:\.\d+)?)\s*(מיליון|מליון|אלף|k|m)?\s*(?:₪|ש["״]?ח|שקל)?/iu);
  if (!match) return undefined;
  let value = number(match[1]!);
  const unit = match[2]?.toLowerCase();
  if (unit === "מיליון" || unit === "מליון" || unit === "m") value *= 1_000_000;
  if (unit === "אלף" || unit === "k") value *= 1_000;
  if (!unit && value < 100) value *= 1_000_000;
  return value >= 10_000 ? value : undefined;
}

function parseRooms(q: string) {
  const match = q.match(/(\d+(?:\.\d)?)\s*(?:חדרים|חד[׳'])/u);
  if (!match) return {};
  const rooms = number(match[1]!);
  if (/(?:לפחות|מעל|מינימום)\s*\d/u.test(q) || /ומעלה/u.test(q)) return { roomsMin: rooms };
  if (/(?:עד|מתחת ל|מקסימום)\s*\d+(?:\.\d)?\s*חד/u.test(q)) return { roomsMax: rooms };
  return { roomsMin: rooms, roomsMax: rooms };
}

export function parseFilters(question: string, cities: readonly string[]): SearchFilters & { matched: boolean } {
  const types = (Object.entries(typeWords) as Array<[PropertyType, RegExp]>).filter(([, re]) => re.test(question)).map(([type]) => type);
  const found = matchCities(question, cities);
  const rooms = parseRooms(question);
  const minPriceMax = parseMoney(question);
  const deadline = anyPattern.test(question) ? "any" : passedPattern.test(question) ? "passed" : "open";
  const sort = /הזול(?:ים|ות|ה)? ביותר|הכי זול|הזולים|הזולות/u.test(question) ? "price_asc"
    : /היקר(?:ים|ות|ה)? ביותר|הכי יקר|היקרים|היקרות/u.test(question) ? "price_desc" : "deadline_soonest";
  const matched = types.length > 0 || found.length > 0 || rooms.roomsMin !== undefined || minPriceMax !== undefined || listingPattern.test(question);
  return { cities: found, propertyTypes: types, ...rooms, minPriceMax, deadline, sort, limit: 5, matched };
}

function pickOrdinal(question: string, ids: readonly string[]) {
  for (const [pattern, index] of ordinals) if (pattern.test(question) && ids[index]) return [ids[index]!];
  return ids.slice(0, 3);
}

/** Deterministic routing. Returns null when only the planner could answer. */
export function routeByRules(raw: string, previousIds: readonly string[], cities: readonly string[]): RuleAction | null {
  const question = normalizeQuestion(raw);
  if (greeting.test(question)) return { kind: "smalltalk", thanks: /תודה|thanks/iu.test(question) };
  if (identity.test(" " + question + " ")) return { kind: "identity" };
  const filters = parseFilters(question, cities);
  const refersBack = previousIds.length > 0 && followUp.test(question + " ");
  const price = pricePattern.test(question);
  const hasNewFilters = Boolean(filters.cities?.length || filters.propertyTypes?.length || filters.roomsMin !== undefined || filters.minPriceMax !== undefined);
  if (price && refersBack && !hasNewFilters) return { kind: "price_previous", ids: pickOrdinal(question, previousIds) };
  if (refersBack && !hasNewFilters && detailsPattern.test(question)) {
    const focus = /טלפון|מייל|ליצור קשר|פרטי קשר|לפנות|עו["״]?ד|עורך ה?דין/u.test(question) ? "contact" : "all";
    return { kind: "details_previous", ids: pickOrdinal(question, previousIds), focus };
  }
  if (filters.matched) {
    const { matched: _matched, ...rest } = filters;
    void _matched;
    return { kind: "search", filters: price ? { ...rest, limit: 3 } : rest, price };
  }
  if (price && previousIds.length) return { kind: "price_previous", ids: previousIds.slice(0, 3) };
  if (price) return { kind: "price_unknown_target" };
  return null;
}
