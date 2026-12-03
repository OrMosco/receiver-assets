import test from "node:test";
import assert from "node:assert/strict";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import {
  formatSourcesLine,
  isSmalltalk,
  numbersAreGrounded,
  renderEvidenceReply,
  smalltalkReply,
  toNaturalSentence,
} from "@/lib/property-agent/reply";

const area: EvidenceFact = {
  id: "registered_area_sqm",
  kind: "fact",
  tool: "get_appraisal_facts",
  text: "השטח הרשום — 98.4 מ״ר",
  source: "לפי השמאות, עמ׳ 2",
};

test("known area fact becomes a short natural sentence with a compact sources line", () => {
  const reply = renderEvidenceReply([area]);
  assert.equal(reply.text, "השטח הרשום של הנכס הוא 98.4 מ״ר.");
  assert.equal(reply.sources, "מקורות: שמאות עמ׳ 2");
  assert.match(reply.text, /98\.4 מ״ר/);
  assert.match(reply.sources!, /שמאות עמ׳ 2/);
});

test("appraisal pages are collapsed into one sources line", () => {
  const facts: EvidenceFact[] = [
    {id: "occupancy", kind: "fact", tool: "get_appraisal_facts", text: "תפוסה במועד השומה — לא מאוכלס", source: "לפי השמאות, עמ׳ 2"},
    {id: "has_building_violations", kind: "fact", tool: "get_appraisal_facts", text: "חריגות בנייה במועד השומה — צוין שאין חריגות", source: "לפי השמאות, עמ׳ 12"},
    {id: "has_mortgage", kind: "fact", tool: "get_appraisal_facts", text: "משכנתה במועד השומה — צוין שאין משכנתה", source: "לפי השמאות, עמ׳ 13"},
    {id: "has_registry_notes", kind: "fact", tool: "get_appraisal_facts", text: "הערות רשם במועד השומה — צוין שאין הערות", source: "לפי השמאות, עמ׳ 13"},
    {id: "appraisal_date", kind: "fact", tool: "get_appraisal_facts", text: "מועד השומה — 6 באוקטובר 2026", source: "לפי השמאות, עמ׳ 2"},
  ];
  const reply = renderEvidenceReply(facts);
  assert.match(reply.text, /6 באוקטובר 2026/);
  assert.match(reply.text, /לא מאוכלס/);
  assert.match(reply.text, /אין חריגות בנייה/);
  assert.doesNotMatch(reply.text, /עובדה|לפי השמאות, עמ׳/);
  assert.equal(reply.sources, "מקורות: שמאות עמ׳ 2, 12, 13");
});

test("listing and public sources stay in the compact line", () => {
  const facts: EvidenceFact[] = [
    {id: "size_sqm", kind: "fact", tool: "get_property", text: "השטח שפורסם במודעה הוא 118 מ״ר.", source: "מודעת הכינוס בעמוד הנכס"},
    {id: "winning_price", kind: "missing", tool: "get_property", text: "אין בנתונים מחיר זכייה מאומת.", source: "הנתונים הציבוריים הזמינים לסוכן בעמוד הנכס"},
  ];
  assert.equal(formatSourcesLine(facts), "מקורות: מודעת הכינוס, הנתונים הציבוריים");
  assert.equal(toNaturalSentence(facts[0]!), "השטח שפורסם במודעה הוא 118 מ״ר.");
});

test("greetings and thanks are recognized, property questions are not", () => {
  assert.equal(isSmalltalk("היי"), true);
  assert.equal(isSmalltalk("תודה!"), true);
  assert.equal(isSmalltalk("שלום"), true);
  assert.equal(isSmalltalk("מה השטח הרשום?"), false);
  assert.equal(isSmalltalk("אפשר לפרט קצת?"), false);
  assert.equal(smalltalkReply("היי").suggestions.length, 4);
  assert.match(smalltalkReply("היי").text, /שלום/);
  assert.match(smalltalkReply("תודה רבה").text, /בשמחה/);
});

test("output check rejects numbers that are not in the evidence", () => {
  assert.equal(numbersAreGrounded("השטח הרשום של הנכס הוא 98.4 מ״ר.", [area]), true);
  assert.equal(numbersAreGrounded("השטח הרשום של הנכס הוא 120 מ״ר.", [area]), false);
});
