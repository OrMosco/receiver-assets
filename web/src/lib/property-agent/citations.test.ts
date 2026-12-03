import test from "node:test";
import assert from "node:assert/strict";
import { chipLabel, evidenceRefs, splitCited, stripMarkers, validateWriterText } from "@/lib/property-agent/citations";
import type { EvidenceFact } from "@/lib/property-agent/evidence";

const area: EvidenceFact = {id: "registered_area_sqm", kind: "fact", tool: "get_appraisal_facts", text: "השטח הרשום — 98.4 מ״ר", source: "שמאות, עמ׳ 2"};
const date: EvidenceFact = {id: "appraisal_date", kind: "fact", tool: "get_appraisal_facts", text: "מועד השומה — 06/10/2026", source: "שמאות, עמ׳ 2"};

test("chip labels are short tags per source", () => {
  assert.equal(chipLabel("שמאות, עמ׳ 2"), "שמאות · עמ׳ 2");
  assert.equal(chipLabel("לפי השמאות, עמ׳ 12"), "שמאות · עמ׳ 12");
  assert.equal(chipLabel("שמאות עמוד 4"), "שמאות · עמ׳ 4");
  assert.equal(chipLabel("מודעת הכינוס בעמוד הנכס · שמאות, עמ׳ 2"), "שמאות · עמ׳ 2");
  assert.equal(chipLabel("מודעת הכינוס בעמוד הנכס"), "מודעת הכינוס");
  assert.equal(chipLabel("מדריך כונס נדל״ן, סעיף 4"), "מדריך כונס");
  assert.equal(chipLabel("הנתונים הציבוריים הזמינים לסוכן בעמוד הנכס"), "נתונים ציבוריים");
  assert.deepEqual(evidenceRefs([area]).map(ref => [ref.ref, ref.chip]), [["E1", "שמאות · עמ׳ 2"]]);
});

test("writer text must use only provided markers and grounded numbers", () => {
  const ok = (text: string, requireMarker = false) => validateWriterText(text, [area, date], requireMarker);
  assert.equal(ok("השטח הרשום הוא 98.4 מ״ר. [E1]"), true);
  assert.equal(ok("השטח הרשום הוא 98.4 מ״ר [E1][E2], והשומה מיום 6/10/2026."), true);
  assert.equal(ok("השטח הרשום הוא 98.4 מ״ר. [E1, E2]"), true);
  assert.equal(ok("השטח הרשום הוא 98.4 מ״ר.", true), false);
  assert.equal(ok("אני העוזר של כונס נדל״ן לנכס הזה."), true);
  assert.equal(ok("השטח הרשום הוא 98.4 מ״ר. [E3]"), false);
  assert.equal(ok("השטח הרשום הוא 98.4 מ״ר. [E0]"), false);
  assert.equal(ok("השטח הרשום הוא 100 מ״ר. [E1]"), false);
  assert.equal(ok("השטח (ראו [מקור]) הוא 98.4. [E1]"), false);
  assert.equal(ok("   "), false);
  assert.equal(validateWriterText("טקסט [E1]", []), false);
});

test("citations split into text and tag groups; a half-streamed marker is hidden", () => {
  assert.deepEqual(splitCited("שלום. [E1][E2] עוד."), [
    {type: "text", text: "שלום."}, {type: "cite", refs: ["E1", "E2"]}, {type: "text", text: " עוד."},
  ]);
  assert.deepEqual(splitCited("שלום [E1, E3]"), [{type: "text", text: "שלום"}, {type: "cite", refs: ["E1", "E3"]}]);
  assert.deepEqual(splitCited("שלום [E"), [{type: "text", text: "שלום "}]);
  assert.equal(stripMarkers("השטח 98.4 מ״ר. [E1][E2]"), "השטח 98.4 מ״ר.");
});
