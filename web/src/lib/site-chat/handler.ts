import { createUIMessageStream, createUIMessageStreamResponse, type UIMessageChunk, type UIMessageStreamWriter } from "ai";
import { z } from "zod";
import type { ChatTurn } from "@/lib/property-agent/chat-types";
import { evidenceRefs } from "@/lib/property-agent/citations";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import {
  basicModeText, emptySearchHint, identityText, priceTargetText, smalltalkText, suggestionsFor, templateText, validateSiteText,
} from "@/lib/site-chat/replies";
import { sectionsToRefs, type ContextSection } from "@/lib/property-agent/context";
import { fallbackText, streamPropertyAnswer, type PropertyAgentBundle } from "@/lib/property-agent/handler";
import { toCard, type ChatCard } from "@/lib/site-chat/inventory";
import { isPropertyScopedTurn } from "@/lib/site-chat/subject";
import { routeByRules, siteSuggestions, subjectSuggestions, type RuleAction } from "@/lib/site-chat/rules";
import type { ChatStatus, SiteChatMessage } from "@/lib/site-chat/types";
import { Collector, knownIds, runGetProperty, runPriceCheck, runSearch, type Workspace } from "@/lib/site-chat/workspace";
import type { PlanResult } from "@/lib/site-chat/planner";

export const maxMessages = 20;
const turnSchema = z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(1500) }).strict();
const requestSchema = z.object({
  messages: z.array(turnSchema).min(1).max(maxMessages),
  context: z.object({ propertyIds: z.array(z.string().uuid()).max(10).default([]) }).strict().default({ propertyIds: [] }),
}).strict().refine(body => {
  const last = body.messages.at(-1)!;
  return last.role === "user" && last.text.length <= 1000;
});
const maxBytes = 70_000;
const unavailable = "הצ׳אט אינו זמין כרגע. אפשר לנסות שוב בהמשך.";
// Identifier/contact patterns are never forwarded to a model.
// Blocks contact details and personal IDs in the user's own words only.
// Plain numbers (prices, areas, gush/helka) and dates are normal real-estate questions and pass.
const sensitive = /[\w.+-]+@[\w-]+\.[\w.]+|(?:\+972|\b0)(?:[\s-]?\d){8,9}\b|תעודת זהות|ת[״"]ז|שם החייב|החייבים?:/u;

export type Access = "allowed" | "guest" | "limited" | "budget";

export type SiteChatServices = {
  enabled: boolean;
  modelEnabled: boolean;
  loadPropertyContext(id: string): Promise<PropertyAgentBundle | null>;
  writeProperty(question: string, history: ChatTurn[], sections: ContextSection[], signal: AbortSignal): ReadableStream<UIMessageChunk>;
  reviseProperty(question: string, history: ChatTurn[], sections: ContextSection[], signal: AbortSignal): Promise<string>;
  workspace(): Promise<Workspace>;
  /** Quota (5/day anonymous, 30/day signed in) and spend caps. Called only before paid turns. */
  authorizeModel(): Promise<Access>;
  plan(question: string, history: ChatTurn[], previousIds: string[], ws: Workspace, out: Collector, signal: AbortSignal): Promise<PlanResult>;
  write(question: string, history: ChatTurn[], facts: EvidenceFact[], note: string, signal: AbortSignal): ReadableStream<UIMessageChunk>;
};

type Writer = UIMessageStreamWriter<SiteChatMessage>;

function json(status: number, data: object) {
  return Response.json(data, { status, headers: { "cache-control": "private, no-store" } });
}

async function readPayload(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) { await reader.cancel(); return null; }
      body += decoder.decode(value, { stream: true });
    }
    return requestSchema.parse(JSON.parse(body + decoder.decode()));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function stream(build: (writer: Writer) => Promise<void> | void) {
  const body = createUIMessageStream<SiteChatMessage>({ execute: ({ writer }) => build(writer), onError: () => unavailable });
  return createUIMessageStreamResponse({ stream: body, headers: { "cache-control": "private, no-store" } });
}

function writeMeta(writer: Writer, out: Collector) {
  if (out.facts.length) writer.write({ type: "data-evidence", id: "evidence", data: { refs: evidenceRefs(out.facts, out.propertyIds) } });
  if (out.cards.length) writer.write({ type: "data-cards", id: "cards", data: { items: out.cards } });
  writer.write({ type: "data-context", id: "context", data: { propertyIds: out.propertyIds } });
}

function writeText(writer: Writer, text: string) {
  writer.write({ type: "text-start", id: "answer" });
  writer.write({ type: "text-delta", id: "answer", delta: text });
  writer.write({ type: "text-end", id: "answer" });
}

function staticReply(out: Collector, text: string, suggestions: readonly string[] = []) {
  return stream(writer => {
    writer.write({ type: "start" });
    writeMeta(writer, out);
    writeText(writer, text);
    if (suggestions.length) writer.write({ type: "data-suggestions", id: "suggestions", data: { items: [...suggestions] } });
    writer.write({ type: "finish" });
  });
}

/** Runs a rule's tools. Returns the deterministic text and fills `out`. */
async function runRule(action: RuleAction, ws: Workspace, out: Collector, modelOn: boolean): Promise<{ text: string; suggestions?: readonly string[] }> {
  switch (action.kind) {
    case "smalltalk": return { text: smalltalkText(action.thanks) };
    case "identity": return { text: identityText(modelOn), suggestions: siteSuggestions };
    case "price_unknown_target": return { text: priceTargetText };
    case "price_previous": {
      const ids = await runPriceCheck(ws, out, action.ids);
      if (!ids.length) return { text: "הנכסים מההודעה הקודמת כבר לא מופיעים באתר. " + priceTargetText };
      return { text: templateText(out.facts, out.lead) };
    }
    case "details_previous": {
      const ids = knownIds(ws, action.ids);
      for (const id of ids) await runGetProperty(ws, out, id, action.focus);
      if (!ids.length) return { text: "הנכסים מההודעה הקודמת כבר לא מופיעים באתר. אפשר לחפש מחדש, למשל \"דירות בחיפה\"." };
      return { text: templateText(out.facts, out.lead) };
    }
    case "search": {
      const result = runSearch(ws, out, action.filters);
      if (result.totalCount === 0) {
        return { text: templateText(out.facts, out.lead) + "\n\n" + emptySearchHint(ws.cities) };
      }
      if (action.price) await runPriceCheck(ws, out, result.items.map(card => card.id));
      const tail = action.price ? "" : "\n\nהנכסים מופיעים בכרטיסים למטה, ואפשר לשאול עליהם עוד, למשל \"האם המחיר שלהם טוב?\".";
      return { text: templateText(out.facts, out.lead) + tail };
    }
  }
}

export async function siteChat(request: Request, services: SiteChatServices) {
  if (!services.enabled) return json(404, { error: unavailable });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json(403, { error: "מקור בקשה לא תקין." });
  if (request.headers.get("content-type")?.split(";")[0]!.trim() !== "application/json") {
    return json(415, { error: "פורמט הבקשה אינו נתמך." });
  }
  const body = await readPayload(request);
  if (!body) return json(400, { error: "יש לשלוח שאלה באורך של עד 1,000 תווים." });
  const history = body.messages.slice(0, -1);
  const question = body.messages.at(-1)!.text;
  const start = performance.now();
  let path = "rules";
  let status = 503;
  try {
    const ws = await services.workspace();
    const previousIds = knownIds(ws, body.context.propertyIds);
    const out = new Collector();
    const action = routeByRules(question, previousIds, ws.cities);
    // Model off: every turn is deterministic. Model on: rules still answer smalltalk and the opening pills for free.
    const scoped = isPropertyScopedTurn(previousIds, action);
    const property = scoped ? ws.listings.find(item => item.id === previousIds[0]) : undefined;
    const opening = siteSuggestions.includes(question) || (scoped && subjectSuggestions.some(pill => pill === question));
    const ruleFirst = action && ((!services.modelEnabled && !scoped) || action.kind === "smalltalk" || (scoped && action.kind === "identity") || opening);
    if (action && ruleFirst) {
      const { text, suggestions } = await runRule(action, ws, out, services.modelEnabled);
      status = 200;
      if (property) out.card(toCard(property, ws.now));
      return staticReply(out, text, suggestions);
    }
    if (!services.modelEnabled) {
      status = 200;
      if (property) return propertyReply(question, history, toCard(property, ws.now), services, request.signal);
      path = "basic";
      return staticReply(out, basicModeText(ws.cities), suggestionsFor());
    }
    if (body.messages.some(turn => turn.role === "user" && sensitive.test(turn.text))) {
      status = 400;
      return json(status, { error: "יש לנסח את השאלה בלי פרטים מזהים או פרטי קשר." });
    }
    const access = await services.authorizeModel();
    if (access !== "allowed") {
      status = { guest: 401, limited: 429, budget: 503 }[access];
      const message = access === "limited" ? "מכסת השאלות להיום נוצלה. אפשר להמשיך מחר."
        : access === "guest" ? "שאלות פתוחות זמינות לחשבונות רשומים. אפשר להתחבר ולנסות שוב."
          : unavailable;
      return json(status, { error: message });
    }
    if (property) {
      status = 200;
      path = "property";
      return propertyReply(question, history, toCard(property, ws.now), services, request.signal);
    }
    path = "model";
    status = 200;
    return modelReply({ question, history, previousIds, ws, out, action, services, signal: request.signal });
  } catch (error) {
    status = 503;
    console.error("[site-chat] turn failed", { name: (error as Error)?.name });
    return json(status, { error: unavailable });
  } finally {
    console.info("[site-chat] turn", { path, status, durationMs: Math.round(performance.now() - start) });
  }
}

function propertyReply(question: string, history: ChatTurn[], card: ChatCard, services: SiteChatServices, signal: AbortSignal) {
  return stream(async writer => {
    writer.write({ type: "start" });
    if (services.modelEnabled) writer.write({ type: "data-status", id: "status", data: { key: "reading_property" }, transient: true });
    const bundle = await services.loadPropertyContext(card.id);
    if (!bundle) {
      writer.write({ type: "data-context", id: "context", data: { propertyIds: [] } });
      writeText(writer, "הנכס אינו זמין לצפייה.");
    } else {
      const previous = history.filter(turn => turn.role === "user").map(turn => turn.text).slice(-3);
      writer.write({ type: "data-evidence", id: "evidence", data: { refs: sectionsToRefs(bundle.sections, [card.id]) } });
      writer.write({ type: "data-cards", id: "cards", data: { items: [card] } });
      writer.write({ type: "data-context", id: "context", data: { propertyIds: [card.id] } });
      if (services.modelEnabled) {
        writer.write({ type: "data-status", id: "status", data: { key: "writing" }, transient: true });
        await streamPropertyAnswer(writer, question, history, previous, bundle,
          { write: services.writeProperty, revise: services.reviseProperty }, signal);
      } else {
        writeText(writer, fallbackText(question, previous, bundle.facts, bundle.sections));
      }
    }
    writer.write({ type: "finish" });
  });
}

/** Streams the writer, then swaps in deterministic text if any number or marker fails validation. */
function modelReply(args: {
  question: string; history: ChatTurn[]; previousIds: string[]; ws: Workspace; out: Collector;
  action: RuleAction | null; services: SiteChatServices; signal: AbortSignal;
}) {
  const { question, history, previousIds, ws, out, action, services, signal } = args;
  return stream(async writer => {
    writer.write({ type: "start" });
    let previous: ChatStatus | undefined;
    function emit(status: ChatStatus) {
      if (previous?.key === status.key && previous.detail === status.detail) return;
      previous = status;
      writer.write({ type: "data-status", id: "status", data: status, transient: true });
    }
    emit({ key: "planning" });
    let plan: PlanResult;
    out.onStatus = emit;
    try {
      plan = await services.plan(question, history, previousIds, ws, out, signal);
    } catch (error) {
      console.error("[site-chat] planner failed", { name: (error as Error)?.name });
      throw error;
    } finally {
      out.onStatus = undefined;
    }
    const fallback = action ? (await runRule(action, ws, new Collector(), true)).text : basicModeText(ws.cities);
    const note = plan.replyKind === "out_of_scope" ? "The question is out of scope; explain briefly why and what you can help with."
      : plan.replyKind === "clarify" ? "Ask one short clarifying question and offer two or three concrete options."
        : "";
    writeMeta(writer, out);
    emit({ key: "writing" });
    let text = "";
    let failed = false;
    try {
      const reader = services.write(question, history, out.facts, note, signal).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value.type === "error") { failed = true; continue; }
        if (value.type === "text-delta") text += value.delta;
        writer.write(value as Parameters<Writer["write"]>[0]);
      }
    } catch {
      failed = true;
    }
    const valid = !failed && validateSiteText(text, out.facts);
    if (!valid) {
      const replacement = out.lead.length ? templateText(out.facts, out.lead) : fallback;
      writer.write({ type: "data-replace", id: "replace", data: { text: replacement } });
    }
    console.info("[site-chat] writer validation", { valid, failed, chars: text.length });
    writer.write({ type: "finish" });
  });
}
