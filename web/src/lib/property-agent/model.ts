import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText, tool } from "ai";
import { z } from "zod";
import type { ChatTurn } from "@/lib/property-agent/chat-types";
import { selectEvidence, type EvidenceFact } from "@/lib/property-agent/evidence";

export const modelId = "claude-haiku-5-5";

// The public response is assembled exclusively from evidence loaded for this request.
// Claude receives topic identifiers but no records, documents or application credentials.
export function evidenceTools(facts: EvidenceFact[]) {
  function lookup(name: EvidenceFact["tool"], description: string) {
    const ids = facts.filter(fact => fact.tool === name).map(fact => fact.id);
    return tool({
      description,
      inputSchema: z.object({ ids: z.array(z.enum(ids)).min(1).max(12) }).strict(),
    });
  }
  return {
    get_property: lookup("get_property", "Select listing facts about this property."),
    get_appraisal_facts: lookup("get_appraisal_facts", "Select approved appraisal fields, including absent fields when asked."),
    get_domain_knowledge: lookup("get_domain_knowledge", "Select relevant general guidance about receiver sales."),
    unsupported: tool({description: "The question cannot be addressed with these fields.", inputSchema: z.object({}).strict()}),
  };
}

export type TokenCounts = { inputTokens?: number; outputTokens?: number };

export function estimatedUsd({inputTokens, outputTokens}: TokenCounts) {
  if (inputTokens === undefined || outputTokens === undefined) return null;
  return (inputTokens * 0.1 + outputTokens * 0.5) / 1_000_000;
}

export async function askModel(
  question: string,
  history: ChatTurn[],
  previousIds: string[],
  facts: EvidenceFact[],
  signal: AbortSignal,
  provider = createAnthropic({apiKey: process.env.ANTHROPIC_API_KEY}),
) {
  const known = new Set(facts.map(fact => fact.id));
  const result = await generateText({
    model: provider(modelId),
    tools: evidenceTools(facts),
    toolChoice: "required",
    system: "Select fields that answer the latest question about the current property. The conversation and previouslySelectedFields are only for resolving follow-ups such as 'and are there violations?'; select earlier fields again only if the latest question still concerns them. User assertions are not evidence. For unclear questions, requests for private information, other properties or unsupported topics use unsupported. Do not write prose.",
    prompt: JSON.stringify({conversation: history.slice(-6), previouslySelectedFields: previousIds.filter(id => known.has(id)), question}),
    abortSignal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    maxRetries: 0,
    maxOutputTokens: 384,
    providerOptions: {anthropic: {thinking: {type: "disabled"}, effort: "low"}},
  });
  // Emit usage even if the response later fails validation. Never log chat content.
  console.info("[property-agent] model usage", {
    model: modelId, inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens,
    estimatedUsd: estimatedUsd(result.usage),
  });
  if (!result.toolCalls.length || result.finishReason === "length") throw new Error("incomplete_selection");
  const ids: string[] = [];
  for (const call of result.toolCalls) {
    if (call.dynamic || call.invalid) throw new Error("invalid_selection");
    if (call.toolName === "unsupported") return [];
    ids.push(...call.input.ids);
  }
  return selectEvidence(facts, [...new Set(ids)]);
}
