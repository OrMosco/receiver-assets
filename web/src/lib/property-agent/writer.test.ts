import test from "node:test";
import assert from "node:assert/strict";
import { evidenceBlock, writerMessages, writerRules } from "@/lib/property-agent/writer";
import type { EvidenceFact } from "@/lib/property-agent/evidence";

const area: EvidenceFact = {id: "registered_area_sqm", kind: "fact", tool: "get_appraisal_facts", text: "השטח הרשום — 98.4 מ״ר", source: "שמאות, עמ׳ 2"};

test("writer sees numbered evidence with source kind but no page numbers", () => {
  assert.equal(evidenceBlock([area]), "[E1] (שמאות, fact) השטח הרשום — 98.4 מ״ר");
  assert.match(writerRules, /Start directly/);
  assert.match(writerRules, /no closing offer/);
});

test("writer history is capped to six turns and starts with a user turn", () => {
  const history = Array.from({length: 9}, (_, index) => ({role: index % 2 ? "assistant" : "user", text: `t${index}`}) as const);
  const messages = writerMessages("שאלה", history);
  assert.equal(messages.at(-1)?.role, "user");
  assert.equal(messages[0]?.role, "user");
  assert.ok(messages.length <= 7);
});
