import test from "node:test";
import assert from "node:assert/strict";
import { createAnthropic } from "@ai-sdk/anthropic";
import { askModel, estimatedUsd, modelId } from "@/lib/property-agent/model";
import type { EvidenceFact } from "@/lib/property-agent/evidence";

const fact: EvidenceFact = {id: "occupancy", tool: "get_appraisal_facts", kind: "fact", text: "תפוסה בשומה", source: "שמאות עמוד 4"};

function fakeProvider(selectedId: string) {
  return createAnthropic({
    apiKey: "test-only",
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.model, modelId);
      assert.equal(body.tools.length, 4);
      assert.ok(!JSON.stringify(body).includes(fact.text));
      return Response.json({
        id: "msg_test", type: "message", role: "assistant", model: modelId,
        content: [
          {type: "text", text: "unverified model prose"},
          {type: "tool_use", id: "tool_1", name: "get_appraisal_facts", input: {ids: [selectedId]}},
        ],
        stop_reason: "tool_use", stop_sequence: null,
        usage: {input_tokens: 200, output_tokens: 40},
      });
    },
  });
}

test("direct SDK tool calling releases only resolved server evidence, never generated prose", async () => {
  const result = await askModel("מה נרשם לגבי תפוסה?", [], [], [fact], new AbortController().signal, fakeProvider(fact.id));
  assert.deepEqual(result, [fact]);
});

test("fabricated source selection fails before publication", async () => {
  await assert.rejects(askModel("שאלה", [], [], [fact], new AbortController().signal, fakeProvider("other_property")));
});

test("usage estimate distinguishes unavailable counters from zero", () => {
  assert.equal(estimatedUsd({}), null);
  assert.equal(estimatedUsd({inputTokens: 0, outputTokens: 0}), 0);
  assert.equal(estimatedUsd({inputTokens: 1000, outputTokens: 200}), 0.0002);
});
