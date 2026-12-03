import { createUIMessageStream, createUIMessageStreamResponse, type UIMessageChunk, type UIMessageStreamWriter } from "ai";
import { z } from "zod";
import { isUuid } from "@/lib/validate";
import type { ChatTurn, PropertyChatMessage } from "@/lib/property-agent/chat-types";
import { evidenceRefs, validateWriterText } from "@/lib/property-agent/citations";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import { answerKnownQuestion } from "@/lib/property-agent/quick-answer";
import { isSmalltalk, renderEvidenceReply, smalltalkReply, unclearReply } from "@/lib/property-agent/reply";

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

type Services = {
  enabled: boolean;
  modelEnabled: boolean;
  load(id: string): Promise<EvidenceFact[] | null>;
  authorizeModel(): Promise<"allowed" | "guest" | "forbidden" | "limited">;
  ask(question: string, history: ChatTurn[], previousIds: string[], facts: EvidenceFact[], signal: AbortSignal): Promise<EvidenceFact[]>;
  write(question: string, history: ChatTurn[], facts: EvidenceFact[], signal: AbortSignal): ReadableStream<UIMessageChunk>;
};

type Writer = UIMessageStreamWriter<PropertyChatMessage>;

function streamResponse(build: (writer: Writer) => Promise<void> | void) {
  const stream = createUIMessageStream<PropertyChatMessage>({execute: ({writer}) => build(writer), onError: () => unavailable});
  return createUIMessageStreamResponse({stream, headers: {"cache-control": "private, no-store"}});
}

function writeEvidence(writer: Writer, facts: EvidenceFact[]) {
  if (facts.length) writer.write({type: "data-evidence", id: "evidence", data: {refs: evidenceRefs(facts)}});
}

function writeText(writer: Writer, text: string) {
  writer.write({type: "text-start", id: "answer"});
  writer.write({type: "text-delta", id: "answer", delta: text});
  writer.write({type: "text-end", id: "answer"});
}

/** Model-free answers use the same message format as streamed ones. */
function staticReply(facts: EvidenceFact[], text: string) {
  return streamResponse(writer => {
    writer.write({type: "start"});
    writeEvidence(writer, facts);
    writeText(writer, text);
    writer.write({type: "finish"});
  });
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
    const facts = await services.load(propertyId);
    if (!facts) {
      status = 404;
      return reply(status, {error: "הנכס אינו זמין לצפייה."});
    }
    if (isSmalltalk(question)) {
      status = 200;
      return staticReply([], smalltalkReply(question).text);
    }
    let selected = answerKnownQuestion(question, previousQuestions, facts);
    if (selected === undefined && services.modelEnabled) {
      // Avoid forwarding identifier/contact patterns from any turn.
      const sensitive = /@|(?:\d[\s().-]*){7,}|(?:\d{2,6}[-/]\d{2}[-/]\d{2,4})|(?:תעודת זהות|ת[״"]ז|שם החייב|החייבים?:)/u;
      if (body.messages.some(turn => sensitive.test(turn.text))) {
        status = 400;
        return reply(status, {error: "יש לנסח את השאלה ללא פרטים מזהים או פרטי קשר."});
      }
      const access = await services.authorizeModel();
      if (access !== "allowed") {
        status = {limited: 429, forbidden: 403, guest: 401}[access];
        return reply(status, {error: access === "limited" ? "מכסת השאלות להיום נוצלה." : "מענה לשאלות פתוחות זמין לחשבונות הבטא."});
      }
      path = "model";
      selected = await services.ask(question, history, body.factIds, facts, request.signal);
      if (selected.length) {
        status = 200;
        return modelReply(question, history, selected, services, request.signal);
      }
    }
    status = 200;
    if (!selected?.length) return staticReply([], unclearReply.text);
    return staticReply(selected, renderEvidenceReply(selected).text);
  } catch {
    status = 503;
    return reply(status, {error: unavailable});
  } finally {
    console.info("[property-agent] turn", {path, status, durationMs: Math.round(performance.now() - start)});
  }
}

/** Streams the writer's prose, then swaps in deterministic text if it fails validation. */
function modelReply(question: string, history: ChatTurn[], selected: EvidenceFact[], services: Services, signal: AbortSignal) {
  return streamResponse(async writer => {
    writer.write({type: "start"});
    writeEvidence(writer, selected);
    let text = "";
    let failed = false;
    try {
      const reader = services.write(question, history, selected, signal).getReader();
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
    const valid = !failed && validateWriterText(text, selected);
    if (!valid) writer.write({type: "data-replace", id: "replace", data: {text: renderEvidenceReply(selected).text}});
    console.info("[property-agent] writer validation", {valid, failed, chars: text.length});
    writer.write({type: "finish"});
  });
}
