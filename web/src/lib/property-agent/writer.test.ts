import test from "node:test";
import assert from "node:assert/strict";
import { contextBlock, type ContextSection } from "@/lib/property-agent/context";
import { writerMessages, writerRules } from "@/lib/property-agent/writer";

const area: ContextSection = {
  id: "appraisal", title: "נתוני השמאות", chip: "שמאות · עמ׳ 2", source: "שמאות, עמ׳ 2",
  text: "השטח הרשום: 98.4 מ״ר", kind: "fact", tool: "get_appraisal_facts",
};

test("writer sees numbered context sections", () => {
  assert.match(contextBlock([area]), /\[E1\] נתוני השמאות \(שמאות · עמ׳ 2\):\nהשטח הרשום: 98\.4 מ״ר/);
  assert.match(writerRules, /כונס נדל״ן/);
  assert.match(writerRules, /Never guess/);
});

test("writer history is capped to six turns and starts with a user turn", () => {
  const history = Array.from({length: 9}, (_, index) => ({role: index % 2 ? "assistant" : "user", text: `t${index}`}) as const);
  const messages = writerMessages("שאלה", history);
  assert.equal(messages.at(-1)?.role, "user");
  assert.equal(messages[0]?.role, "user");
  assert.ok(messages.length <= 7);
});
