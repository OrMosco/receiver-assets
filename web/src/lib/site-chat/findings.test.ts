import test from "node:test";
import assert from "node:assert/strict";
import { parseFindings, sourceHref, isPropertyHref, withoutFindingTags, buildSourceModel, citationNumbers } from "@/lib/site-chat/findings";
import { validateSiteText, templateText } from "@/lib/site-chat/replies";
import { validateWriterText } from "@/lib/property-agent/citations";
import type { EvidenceFact } from "@/lib/property-agent/evidence";

const facts: EvidenceFact[] = [
  { id: "price", kind: "fact", tool: "price_check", source: "שמאות", text: "המחיר הוא 500." },
  { id: "missing", kind: "missing", tool: "price_check", source: "מודעה", text: "אין מועד." },
];

test("typed list keeps grouped markers and falls back to fact for unknown and untyped entries", () => {
  const result = parseFindings("- price:: מחיר [E1, E2]\n* other:: עובדה [E2]\n- כתובת\n\nסיכום");
  assert.deepEqual(result, { findings: [{ type: "price", text: "מחיר [E1, E2]" }, { type: "fact", text: "עובדה [E2]" }, { type: "fact", text: "כתובת" }], summary: "סיכום", pending: null });
});

test("an open streamed line stays pending; stored prose is preserved", () => {
  assert.deepEqual(parseFindings("- risk:: סייג\r\n- fact:: עוב", true), { findings: [{ type: "risk", text: "סייג" }], summary: "", pending: "- fact:: עוב" });
  assert.equal(parseFindings("שלום\n- עוד").summary, "שלום\n- עוד");
});

test("both validators enforce evidence markers and grounded numbers in formatted responses", () => {
  const text = templateText(facts, ["price", "missing"]);
  assert.deepEqual(parseFindings(text).findings.map(f => f.type), ["price", "missing"]);
  assert.equal(withoutFindingTags(text), "- המחיר הוא 500. [E1]\n- אין מועד. [E2]");
  assert.equal(templateText(facts, ["price"]), "המחיר הוא 500. [E1]");
  for (const validate of [validateSiteText, validateWriterText]) {
    assert.ok(validate(text, facts));
    assert.equal(validate(text + " [price]", facts), false);
    assert.equal(validate(text + " 999", facts), false);
  }
});

test("links are generated only from a property ID, never from the fact's body or guide", () => {
  const id = "9a64b132-7d79-4fe2-b029-5bb1b69ef625";
  assert.equal(sourceHref({ ...facts[0], id: `price:${id}:min` }), `/properties/${id}`);
  assert.equal(sourceHref(facts[1], [id]), `/properties/${id}`);
  assert.equal(sourceHref({ ...facts[0], source: "מדריך כונס" }, [id]), null);
  assert.equal(sourceHref(facts[1], ["../bad"]), null);
  assert.equal(isPropertyHref("https://example.com"), false);
});

test("findings: tolerates a space before :: and an untyped lead bullet", () => {
  const text = [
    "- נמצאו 2 נכסים שהמועד שלהם עבר:",
    "- fact :: דירת 4 חדרים ברפאל סוויסה [E2]",
    "- missing :: שטח הדירות לא פורסם",
    "",
    "אפשר לפנות לכונס.",
  ].join("\n");
  const { findings, summary } = parseFindings(text);
  assert.deepEqual(findings.map(f => f.type), ["fact", "fact", "missing"]);
  assert.ok(findings.every(f => !/::|^fact|^missing/u.test(f.text)));
  assert.equal(summary, "אפשר לפנות לכונס.");
  assert.equal(withoutFindingTags("- fact :: א\n- risk::ב"), "- א\n- ב");
});

const A = "9a64b132-7d79-4fe2-b029-5bb1b69ef625";
const Bp = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
const ref = (n: number, href: string | null, chip = "מודעת הכינוס") => ({ ref: `E${n}`, href, chip, source: chip });

test("citations to the same property page collapse into one source with one number", () => {
  const refs = [ref(1, `/properties/${A}`, "נתונים ציבוריים"), ref(2, `/properties/${A}`), ref(3, `/properties/${A}`, "שמאות")];
  const model = buildSourceModel("- fact:: א [E2]\n- fact:: ב [E3]\n\nג [E1]", refs);
  assert.equal(model.sources.length, 1);
  assert.equal(model.showInline, false);
  assert.deepEqual(citationNumbers(["E2"], model), []);
});

test("display numbers are sequential in first-appearance order, not E# index", () => {
  const refs = [ref(1, null, "מדריך כונס"), ref(2, `/properties/${A}`), ref(3, `/properties/${Bp}`)];
  const model = buildSourceModel("א [E3] ב [E2] ג [E1]", refs);
  assert.deepEqual(model.sources.map(s => [s.number, s.refs]), [[1, ["E3"]], [2, ["E2"]], [3, ["E1"]]]);
  assert.equal(model.showInline, true);
});

test("several markers in one cluster that share a source show one number; distinct sources keep order", () => {
  const refs = [ref(1, `/properties/${A}`), ref(2, `/properties/${A}`, "שמאות"), ref(3, null, "מדריך כונס")];
  const model = buildSourceModel("א [E2][E1][E3]", refs);
  assert.deepEqual(citationNumbers(["E2", "E1", "E3"], model), [1, 2]);
  assert.deepEqual(citationNumbers(["E1", "E2"], model), [1]);
});

test("unlinked citations group by chip title; different properties stay separate and get distinguishable labels", () => {
  const guide = [ref(1, null, "מדריך כונס"), ref(2, null, "מדריך כונס")];
  assert.equal(buildSourceModel("א [E1] ב [E2]", guide).sources.length, 1);
  const two = [ref(1, `/properties/${A}`), ref(2, `/properties/${Bp}`)];
  const model = buildSourceModel("א [E1] ב [E2]", two, [
    { id: A, address: "הרצל 12, פלורנטין, תל אביב-יפו" },
    { id: Bp, address: "הנביאים 5, חיפה" },
  ]);
  assert.deepEqual(model.sources.map(s => s.label), ["מודעת הכינוס · הרצל 12", "מודעת הכינוס · הנביאים 5"]);
});

test("a partial marker at the end of a streamed chunk is ignored", () => {
  const refs = [ref(1, `/properties/${A}`), ref(2, null, "מדריך כונס")];
  assert.equal(buildSourceModel("א [E1] ב [E", refs).sources.length, 1);
});
