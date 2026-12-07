import test from "node:test";
import assert from "node:assert/strict";
import { parseFindings, sourceHref, isPropertyHref, withoutFindingTags } from "@/lib/site-chat/findings";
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
