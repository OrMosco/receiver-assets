"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isTextUIPart } from "ai";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/button";
import { ChatIcon, CheckIcon, CopyIcon, RefreshIcon, StopIcon } from "@/components/icons";
import type { ChatTurn, EvidenceRef, PropertyChatMessage } from "@/lib/property-agent/chat-types";
import { splitCited, stripMarkers } from "@/lib/property-agent/citations";
import { suggestedQuestions } from "@/lib/property-agent/reply";

const pill = "min-h-11 rounded-full border border-border bg-surface px-4 text-chip text-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
const iconButton = "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function IconButton({
  label, onClick, children,
}: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={iconButton}>
      {children}
    </button>
  );
}
const maxHistory = 20;
const maxChars = 1500;

class ChatRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function chatFetch(input: RequestInfo | URL, init?: RequestInit) {
  const response = await fetch(input, init);
  if (response.ok) return response;
  let message = "לא הצלחנו לקבל תשובה כרגע.";
  try {
    const body = await response.json();
    if (typeof body?.error === "string") message = body.error;
  } catch {
    // Keep the generic message.
  }
  throw new ChatRequestError(message, response.status);
}

function userText(message: PropertyChatMessage) {
  return message.parts.filter(isTextUIPart).map((part) => part.text).join("");
}

function answerOf(message: PropertyChatMessage) {
  let text = "";
  let refs: EvidenceRef[] = [];
  let replacement: string | undefined;
  for (const part of message.parts) {
    if (part.type === "text") text += part.text;
    else if (part.type === "data-evidence") refs = part.data.refs;
    else if (part.type === "data-replace") replacement = part.data.text;
  }
  return { text: replacement ?? text, refs };
}

function Avatar() {
  return (
    <span aria-hidden="true" className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
      <ChatIcon className="size-4" />
    </span>
  );
}

function Loader() {
  return (
    <div className="flex items-start gap-2" role="status" aria-label="מכינים תשובה">
      <Avatar />
      <span className="flex items-center gap-1 py-3" aria-hidden="true">
        {[0, 150, 300].map((delay) => (
          <span key={delay} className="size-2 animate-pulse rounded-full bg-muted" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </span>
    </div>
  );
}

function Prose({ messageId, text, refs, streaming }: { messageId: string; text: string; refs: EvidenceRef[]; streaming: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const byRef = new Map(refs.map((ref) => [ref.ref, ref]));
  const parts = splitCited(text);
  const opened = parts.flatMap((part, index) => (part.type === "cite" ? [{ key: `${messageId}:${index}`, part }] : []))
    .find(({ key }) => key === open);
  const detail = opened ? groupByChip(opened.part.refs, byRef) : [];

  return (
    <div className="space-y-2">
      <p className="text-body leading-7 whitespace-pre-line">
        {parts.map((part, index) => {
          if (part.type === "text") return <span key={index}>{part.text}</span>;
          const key = `${messageId}:${index}`;
          return groupByChip(part.refs, byRef).map(({ chip, items }) => (
            <button
              key={`${key}:${chip}`}
              type="button"
              aria-expanded={open === key}
              onClick={() => setOpen(open === key ? null : key)}
              className="mx-1 inline-flex items-center rounded-full border border-border bg-surface px-2 text-meta text-muted hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title={items.map((item) => item.text).join("\n")}
            >
              {chip}
            </button>
          ));
        })}
        {streaming && <span aria-hidden="true" className="ms-1 inline-block h-4 w-0.5 animate-pulse bg-foreground align-middle" />}
      </p>
      {detail.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-border bg-surface px-3 py-2 text-meta text-muted">
          {detail.flatMap(({ items }) => items).map((item) => (
            <li key={item.ref}>{item.text} <span className="text-muted">({item.source})</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function groupByChip(refs: string[], byRef: Map<string, EvidenceRef>) {
  const groups = new Map<string, EvidenceRef[]>();
  for (const ref of refs) {
    const item = byRef.get(ref);
    if (!item) continue;
    groups.set(item.chip, [...(groups.get(item.chip) ?? []), item]);
  }
  return [...groups].map(([chip, items]) => ({ chip, items }));
}

export function PropertyAgentChat({ propertyId }: { propertyId: string }) {
  const transport = useMemo(() => new DefaultChatTransport<PropertyChatMessage>({
    api: `/api/properties/${propertyId}/chat`,
    fetch: chatFetch,
    prepareSendMessagesRequest: ({ messages }) => {
      const turns = messages.flatMap((message): ChatTurn[] => {
        if (message.role === "user") return [{ role: "user", text: userText(message).trim() }];
        if (message.role !== "assistant") return [];
        const text = stripMarkers(answerOf(message).text);
        return text ? [{ role: "assistant", text }] : [];
      }).filter((turn) => turn.text).map((turn) => ({ ...turn, text: turn.text.slice(0, maxChars) })).slice(-maxHistory);
      const lastAnswer = messages.findLast((message) => message.role === "assistant");
      const factIds = lastAnswer ? answerOf(lastAnswer).refs.map((ref) => ref.id).slice(0, 12) : [];
      return { body: { messages: turns, factIds } };
    },
  }), [propertyId]);
  const { messages, sendMessage, regenerate, stop, status, error, clearError } = useChat<PropertyChatMessage>({ transport });
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: "nearest" }); }, [messages, status, error]);

  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const lastAnswerText = last?.role === "assistant" ? answerOf(last).text.trim() : "";
  const showLoader = status === "submitted" || (status === "streaming" && !lastAnswerText);
  const started = messages.length > 0 || error !== undefined;

  function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    clearError();
    setDraft("");
    void sendMessage({ text: question.slice(0, 1000) });
  }

  async function copy(message: PropertyChatMessage) {
    try {
      await navigator.clipboard.writeText(stripMarkers(answerOf(message).text));
      setCopied(message.id);
      setTimeout(() => setCopied((current) => (current === message.id ? null : current)), 1500);
    } catch {
      // Clipboard can be unavailable; the text stays selectable.
    }
  }

  const failure = error instanceof ChatRequestError ? error : null;
  const failureMessage = error ? (failure?.message ?? "לא הצלחנו לקבל תשובה כרגע.") : null;

  return (
    <details className="rounded-2xl border border-border bg-card p-5 sm:p-6" id="property-chat" dir="rtl">
      <summary className="cursor-pointer rounded-lg text-h2 text-title focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChatIcon className="mx-1 inline size-5 text-primary" /> שאלו על הנכס
      </summary>

      {!started && (
        <div className="mt-6 flex flex-col items-center gap-3 text-center">
          <h3 className="text-h3 text-title">מה תרצו לדעת על הנכס?</h3>
          <p className="text-body text-muted">אפשר לשאול על השטח, השמאות, התפוסה ועוד.</p>
        </div>
      )}

      <div role="log" aria-label="השיחה על הנכס" aria-live="polite" className="mt-4 space-y-5">
        {messages.map((message, index) => {
          if (message.role === "user") {
            return (
              <div key={message.id} className="flex justify-start">
                <p className="wrap-anywhere max-w-md rounded-2xl bg-primary px-4 py-2 text-body text-primary-foreground">{userText(message)}</p>
              </div>
            );
          }
          const { text, refs } = answerOf(message);
          const streaming = status === "streaming" && index === messages.length - 1;
          if (!text.trim() && streaming) return null;
          return (
            <div key={message.id} className="flex items-start gap-2">
              <Avatar />
              <div className="min-w-0 flex-1 space-y-2">
                <Prose messageId={message.id} text={text} refs={refs} streaming={streaming} />
                {!streaming && text.trim() && (
                  <div className="flex flex-wrap items-center gap-1">
                    <IconButton label={copied === message.id ? "הועתק" : "העתקה"} onClick={() => void copy(message)}>
                      {copied === message.id ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
                    </IconButton>
                    {index === messages.length - 1 && !busy && (
                      <IconButton label="תשובה חדשה" onClick={() => { clearError(); void regenerate(); }}>
                        <RefreshIcon className="size-4" />
                      </IconButton>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {showLoader && <Loader />}
        {failureMessage && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3">
            <p className="text-body text-warning-text">{failureMessage}</p>
            {failure?.status !== 401 && (
              <IconButton label="ניסיון חוזר" onClick={() => { clearError(); void regenerate(); }}>
                <RefreshIcon className="size-4" />
              </IconButton>
            )}
            {failure?.status === 401 && (
              <Link className={buttonClass("secondary")} href={`/login?next=${encodeURIComponent(`/properties/${propertyId}`)}`}>התחברות לחשבון</Link>
            )}
          </div>
        )}
        <div ref={end} />
      </div>

      {!started && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {suggestedQuestions.map((question) => (
            <button key={question} type="button" className={pill} disabled={busy} onClick={() => ask(question)}>{question}</button>
          ))}
        </div>
      )}

      <form
        className={`mt-4 space-y-2 ${started ? "sticky bottom-0 -mx-5 border-t border-border bg-card px-5 pb-1 pt-3 sm:-mx-6 sm:px-6" : ""}`}
        onSubmit={(event) => { event.preventDefault(); ask(draft); }}
      >
        <label htmlFor="property-chat-question" className="sr-only">השאלה שלך על הנכס</label>
        <div className="flex items-end gap-2">
          <textarea
            id="property-chat-question"
            rows={2}
            maxLength={1000}
            placeholder="כתבו שאלה על הנכס"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                ask(draft);
              }
            }}
            className="block w-full resize-none rounded-lg border border-input bg-surface px-3 py-2 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {status === "streaming"
            ? (
              <button type="button" aria-label="עצירה" title="עצירה" onClick={() => void stop()} className={`${iconButton} min-h-11 min-w-11 border border-input bg-surface`}>
                <StopIcon className="size-4" />
              </button>
            )
            : <Button type="submit" className="min-h-11 px-4" disabled={busy || !draft.trim()}>שליחה</Button>}
        </div>
        {started && (
          <p className="text-meta text-muted">המידע לבדיקה ראשונית בלבד ואינו ייעוץ משפטי או שמאי. לפני הגשת הצעה יש לאמת את הפרטים במסמכי המכר.</p>
        )}
      </form>
    </details>
  );
}
