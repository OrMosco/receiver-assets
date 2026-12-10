import test from "node:test";
import assert from "node:assert/strict";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import {
  isIdentityQuestion,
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

test("known area fact becomes one natural sentence with an evidence marker", () => {
  const reply = renderEvidenceReply([area]);
  assert.equal(reply.text, "השטח הרשום של הנכס הוא 98.4 מ״ר. [E1]");
});

test("status facts merge into flowing paragraphs and each fact is cited", () => {
  const facts: EvidenceFact[] = [
    {id: "occupancy", kind: "fact", tool: "get_appraisal_facts", text: "תפוסה במועד השומה — לא מאוכלס", source: "לפי השמאות, עמ׳ 2"},
    {id: "has_building_violations", kind: "fact", tool: "get_appraisal_facts", text: "חריגות בנייה במועד השומה — צוין שאין חריגות", source: "לפי השמאות, עמ׳ 12"},
    {id: "has_mortgage", kind: "fact", tool: "get_appraisal_facts", text: "משכנתה במועד השומה — צוין שאין משכנתה", source: "לפי השמאות, עמ׳ 13"},
    {id: "appraisal_date", kind: "fact", tool: "get_appraisal_facts", text: "מועד השומה — 6 באוקטובר 2026", source: "לפי השמאות, עמ׳ 2"},
  ];
  const reply = renderEvidenceReply(facts);
  assert.match(reply.text, /6 באוקטובר 2026/);
  assert.match(reply.text, /לא מאוכלס/);
  assert.match(reply.text, /אין חריגות בנייה/);
  assert.match(reply.text, /(?:\[E\d\]\s*){4}$/);
  assert.equal(reply.text.includes("\n\n"), false);
});

test("listing sentences keep the natural form", () => {
  const listing: EvidenceFact = {id: "size_sqm", kind: "fact", tool: "get_property", text: "השטח שפורסם במודעה הוא 118 מ״ר.", source: "מודעת הכינוס בעמוד הנכס"};
  assert.equal(toNaturalSentence(listing), "השטח שפורסם במודעה הוא 118 מ״ר.");
});

test("greetings and thanks are recognized, property questions are not", () => {
  assert.equal(isSmalltalk("היי"), true);
  assert.equal(isSmalltalk("תודה!"), true);
  assert.equal(isSmalltalk("שלום"), true);
  assert.equal(isSmalltalk("מה השטח הרשום?"), false);
  assert.equal(isSmalltalk("אפשר לפרט קצת?"), false);
  assert.equal(isIdentityQuestion("מי אתה?"), true);
  assert.equal(isIdentityQuestion("מה אפשר לשאול"), true);
  assert.equal(isIdentityQuestion("מה השטח הרשום?"), false);
  assert.match(smalltalkReply("מי אתה?").text, /כונס נדל״ן/);
  assert.equal("suggestions" in smalltalkReply("היי"), false);
  assert.match(smalltalkReply("היי").text, /שלום/);
  assert.match(smalltalkReply("תודה רבה").text, /בשמחה/);
});

test("output check rejects numbers that are not in the evidence", () => {
  assert.equal(numbersAreGrounded("השטח הרשום של הנכס הוא 98.4 מ״ר.", [area]), true);
  assert.equal(numbersAreGrounded("השטח הרשום של הנכס הוא 120 מ״ר.", [area]), false);
});

test("number check ignores markers and leading zeros", () => {
  const dated: EvidenceFact = {...area, text: "מועד השומה — 06/10/2026"};
  assert.equal(numbersAreGrounded("מועד השומה הוא 6 באוקטובר 2026. [E1]", [dated]), true);
  assert.equal(numbersAreGrounded("מועד השומה הוא 7 באוקטובר 2026. [E1]", [dated]), false);
  assert.equal(numbersAreGrounded("השטח 98.4 מ״ר. [E1]", [area]), true);
  assert.equal(numbersAreGrounded("התאריך 06/10/2026 [E1]", [dated]), true);
});
