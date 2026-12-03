import { z } from "zod";
import { isUuid } from "@/lib/validate";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import { answerKnownQuestion } from "@/lib/property-agent/quick-answer";
import { isSmalltalk, renderEvidenceReply, smalltalkReply, unclearReply } from "@/lib/property-agent/reply";

const questionSchema = z.string().trim().min(1).max(1000);
const requestSchema = z.object({
  question: questionSchema,
  previousQuestions: z.array(questionSchema).max(3).default([]),
}).strict();
const maxBytes = 20000;
const unavailable = "הצ׳אט אינו זמין כרגע. אפשר לנסות שוב בהמשך.";

type Services = {
  enabled: boolean;
  modelEnabled: boolean;
  load(id: string): Promise<EvidenceFact[] | null>;
  authorizeModel(): Promise<"allowed" | "guest" | "forbidden" | "limited">;
  ask(question: string, previous: string[], facts: EvidenceFact[], signal: AbortSignal): Promise<EvidenceFact[]>;
};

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
  const {question, previousQuestions} = body;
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
      return reply(status, {propertyId, facts: [], ...smalltalkReply(question)});
    }
    let selected = answerKnownQuestion(question, previousQuestions, facts);
    if (selected === undefined && services.modelEnabled) {
      // Avoid forwarding identifier/contact patterns from any user turn.
      const sensitive = /@|(?:\d[\s().-]*){7,}|(?:\d{2,6}[-/]\d{2}[-/]\d{2,4})|(?:תעודת זהות|ת[״"]ז|שם החייב|החייבים?:)/u;
      if ([question, ...previousQuestions].some(turn => sensitive.test(turn))) {
        status = 400;
        return reply(status, {error: "יש לנסח את השאלה ללא פרטים מזהים או פרטי קשר."});
      }
      const access = await services.authorizeModel();
      if (access !== "allowed") {
        status = {limited: 429, forbidden: 403, guest: 401}[access];
        return reply(status, {error: access === "limited" ? "מכסת השאלות להיום נוצלה." : "מענה לשאלות פתוחות זמין לחשבונות הבטא."});
      }
      path = "model";
      selected = await services.ask(question, previousQuestions, facts, request.signal);
    }
    status = 200;
    if (!selected?.length) return reply(status, {propertyId, facts: [], ...unclearReply});
    return reply(status, {propertyId, facts: selected, ...renderEvidenceReply(selected)});
  } catch {
    status = 503;
    return reply(status, {error: unavailable});
  } finally {
    console.info("[property-agent] turn", {path, status, durationMs: Math.round(performance.now() - start)});
  }
}
