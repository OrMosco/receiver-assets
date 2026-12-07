import { createUIMessageStream, createUIMessageStreamResponse, type UIMessageChunk, type UIMessageStreamWriter } from "ai";
import { z } from "zod";
import { isUuid } from "@/lib/validate";
import type { ChatTurn, EvidenceRef, PropertyChatMessage } from "@/lib/property-agent/chat-types";
import { evidenceRefs, validateWriterText } from "@/lib/property-agent/citations";
import type { ContextSection, PackedContext } from "@/lib/property-agent/context";
import { sectionsToRefs } from "@/lib/property-agent/context";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import { answerKnownQuestion } from "@/lib/property-agent/quick-answer";
import { isIdentityQuestion, isSmalltalk, renderEvidenceReply, smalltalkReply, unclearReply } from "@/lib/property-agent/reply";

export const maxMessages = 20;
export const maxMessageChars = 1500;
const turnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string().trim().min(1).max(maxMessageChars),
}).strict();
const requestSchema = z.object({
  messages: z.array(turnSchema).min(1).max(maxMessages),
  factIds: z.array(z.string().max(60)).max(12).default([]),
}).strict().refine(body => {
  const last = body.messages.at(-1)!;
  return last.role === "user" && last.text.length <= 1000;
});
const maxBytes = 70000;
const unavailable = "הצ׳אט אינו זמין כרגע. אפשר לנסות שוב בהמשך.";

export type PropertyAgentBundle = PackedContext & { facts: EvidenceFact[] };

type Services = {
  enabled: boolean;
  modelEnabled: boolean;
  load(id: string): Promise<PropertyAgentBundle | null>;
  authorizeModel(): Promise<"allowed" | "guest" | "forbidden" | "limited">;
  write(question: string, history: ChatTurn[], sections: ContextSection[], signal: AbortSignal): ReadableStream<UIMessageChunk>;
  revise(question: string, history: ChatTurn[], sections: ContextSection[], signal: AbortSignal): Promise<string>;
};

type Writer = UIMessageStreamWriter<PropertyChatMessage>;

function streamResponse(build: (writer: Writer) => Promise<void> | void) {
  const stream = createUIMessageStream<PropertyChatMessage>({execute: ({writer}) => build(writer), onError: () => unavailable});
  return createUIMessageStreamResponse({stream, headers: {"cache-control": "private, no-store"}});
}

function writeEvidence(writer: Writer, refs: EvidenceRef[]) {
  if (refs.length) writer.write({type: "data-evidence", id: "evidence", data: {refs}});
}

function writeText(writer: Writer, text: string) {
  writer.write({type: "text-start", id: "answer"});
  writer.write({type: "text-delta", id: "answer", delta: text});
  writer.write({type: "text-end", id: "answer"});
}

/** Model-free answers use the same message format as streamed ones. */
function staticReply(facts: EvidenceFact[], text: string, sections: ContextSection[] = []) {
  const refs = sections.length ? sectionsToRefs(sections) : evidenceRefs(facts);
  return streamResponse(writer => {
    writer.write({type: "start"});
    writeEvidence(writer, refs);
    writeText(writer, text);
    writer.write({type: "finish"});
  });
}

function sectionIndex(fact: EvidenceFact, sections: ContextSection[]) {
  const exact = sections.findIndex(section => section.id === fact.id);
  if (exact >= 0) return exact;
  if (fact.tool === "get_appraisal_facts") return sections.findIndex(section => section.id === "appraisal" || section.id.startsWith("appraisal"));
  if (["receiver_name", "law_firm", "lawyer_email", "lawyer_phone", "how_to_submit", "private_parties"].includes(fact.id)) {
    return sections.findIndex(section => section.id === "contact");
  }
  if (fact.tool === "get_domain_knowledge") return sections.findIndex(section => section.id === "checklist");
  return sections.findIndex(section => section.id === "listing");
}

export function fallbackText(question: string, previousQuestions: string[], facts: EvidenceFact[], sections: ContextSection[]) {
  if (isIdentityQuestion(question) || isSmalltalk(question)) return smalltalkReply(question).text;
  const selected = answerKnownQuestion(question, previousQuestions, facts);
  if (!selected?.length) return unclearReply.text;
  const marks = [...new Set(selected.flatMap(fact => {
    const index = sectionIndex(fact, sections);
    return index >= 0 ? [`[E${index + 1}]`] : [];
  }))];
  const prose = renderEvidenceReply(selected).text.replace(/\s*\[E\d+(?:\s*,\s*E\d+)*\]/gu, "").trim();
  return marks.length ? `${prose} ${marks.join("")}` : prose;
}

function reply(status: number, data: object) {
  return Response.json(data, {status, headers: {"cache-control": "private, no-store"}});
}

async function readPayload(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", {fatal: true});
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, {stream: true});
    }
    return requestSchema.parse(JSON.parse(body + decoder.decode()));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function propertyChat(request: Request, propertyId: string, services: Services) {
  if (!services.enabled) return reply(404, {error: unavailable});
  if (!isUuid(propertyId)) return reply(400, {error: "מזהה נכס לא תקין."});
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return reply(403, {error: "מקור בקשה לא תקין."});
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return reply(415, {error: "פורמט הבקשה אינו נתמך."});
  }
  const body = await readPayload(request);
  if (!body) return reply(400, {error: "יש לשלוח שאלה באורך של עד 1,000 תווים."});
  const history = body.messages.slice(0, -1);
  const question = body.messages.at(-1)!.text;
  const previousQuestions = history.filter(turn => turn.role === "user").map(turn => turn.text).slice(-3);
  const start = performance.now();
  let path = "structured";
  let status = 503;
  try {
    const bundle = await services.load(propertyId);
    if (!bundle) {
      status = 404;
      return reply(status, {error: "הנכס אינו זמין לצפייה."});
    }
    const {facts, sections, chars, tokens} = bundle;
    if (services.modelEnabled && !isSmalltalk(question)) {
      // Only inspect user turns: assistant text may legitimately repeat published contact details.
      const sensitive = /@|(?:\d[\s().-]*){7,}|(?:\d{2,6}[-/]\d{2}[-/]\d{2,4})|(?:תעודת זהות|ת[״"]ז|שם החייב|החייבים?:)/u;
      if (body.messages.filter(turn => turn.role === "user").some(turn => sensitive.test(turn.text))) {
        status = 400;
        return reply(status, {error: "יש לנסח את השאלה ללא פרטים מזהים או פרטי קשר."});
      }
      const access = await services.authorizeModel();
      if (access !== "allowed") {
        status = {limited: 429, forbidden: 403, guest: 401}[access];
        return reply(status, {error: access === "limited" ? "מכסת השאלות להיום נוצלה." : "מענה לשאלות פתוחות זמין לחשבונות הבטא."});
      }
      path = "model";
      status = 200;
      console.info("[property-agent] context", {chars, tokens, sections: sections.length});
      return modelReply(question, history, previousQuestions, bundle, services, request.signal);
    }
    status = 200;
    if (isSmalltalk(question) || isIdentityQuestion(question)) {
      return staticReply([], smalltalkReply(question).text);
    }
    const selected = answerKnownQuestion(question, previousQuestions, facts);
    if (!selected?.length) return staticReply([], unclearReply.text);
    return staticReply(selected, renderEvidenceReply(selected).text);
  } catch {
    status = 503;
    return reply(status, {error: unavailable});
  } finally {
    console.info("[property-agent] turn", {path, status, durationMs: Math.round(performance.now() - start)});
  }
}

/** Streams the writer's prose; on a failed check, revise once, then fall back to deterministic text. */
function modelReply(
  question: string,
  history: ChatTurn[],
  previousQuestions: string[],
  bundle: PropertyAgentBundle,
  services: Services,
  signal: AbortSignal,
) {
  const {sections} = bundle;
  return streamResponse(async writer => {
    writer.write({type: "start"});
    writeEvidence(writer, sectionsToRefs(sections));
    await streamPropertyAnswer(writer, question, history, previousQuestions, bundle, services, signal);
    writer.write({type: "finish"});
  });
}

export async function streamPropertyAnswer(
  writer: Pick<Writer, "write">, question: string, history: ChatTurn[], previousQuestions: string[],
  bundle: PropertyAgentBundle, services: Pick<Services, "write" | "revise">, signal: AbortSignal,
) {
  const {facts, sections} = bundle;
  let text = "";
  let failed = false;
  try {
    const reader = services.write(question, history, sections, signal).getReader();
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (value.type === "error") { failed = true; continue; }
      if (value.type === "text-delta") text += value.delta;
      writer.write(value as Parameters<Writer["write"]>[0]);
    }
  } catch {
    failed = true;
  }
  let valid = !failed && validateWriterText(text, sections);
  let attempt = "first";
  if (!valid) {
    attempt = "retry";
    try {
      const revised = (await services.revise(question, history, sections, signal)).trim();
      if (validateWriterText(revised, sections)) {
        text = revised;
        valid = true;
      }
    } catch {
      valid = false;
    }
  }
  if (!valid) {
    attempt = "fallback";
    text = fallbackText(question, previousQuestions, facts, sections);
  }
  if (attempt !== "first") writer.write({type: "data-replace", id: "replace", data: {text}});
  console.info("[property-agent] writer validation", {valid, failed, attempt, chars: text.length});
}
