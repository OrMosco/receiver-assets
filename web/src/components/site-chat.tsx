"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isTextUIPart } from "ai";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getConversationStore } from "@/components/conversation-store";
import { ArrowRightIcon, ChatIcon, CheckIcon, CopyIcon, RefreshIcon, StopIcon } from "@/components/icons";
import { formatShekel, formatShortDateTime, formatSqm } from "@/lib/format";
import type { ChatTurn, EvidenceRef } from "@/lib/property-agent/chat-types";
import { splitCited, stripMarkers } from "@/lib/property-agent/citations";
import { chatPath, messagesEqual, NEW_CHAT_REQUEST, nextDraftConversationId, parseConversationId, titleFromMessages } from "@/lib/site-chat/conversations";
import type { ChatCard } from "@/lib/site-chat/inventory";
import { siteSuggestions } from "@/lib/site-chat/rules";
import type { SiteChatMessage } from "@/lib/site-chat/types";

const pill = "min-h-11 rounded-full border border-border bg-surface px-4 text-chip text-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
const iconButton = "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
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

function IconButton({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={iconButton}>
      {children}
    </button>
  );
}

function userText(message: SiteChatMessage) {
  return message.parts.filter(isTextUIPart).map((part) => part.text).join("");
}

function answerOf(message: SiteChatMessage) {
  let text = "";
  let refs: EvidenceRef[] = [];
  let cards: ChatCard[] = [];
  let ids: string[] = [];
  let suggestions: string[] = [];
  let replacement: string | undefined;
  for (const part of message.parts) {
    if (part.type === "text") text += part.text;
    else if (part.type === "data-evidence") refs = part.data.refs;
    else if (part.type === "data-cards") cards = part.data.items;
    else if (part.type === "data-context") ids = part.data.propertyIds;
    else if (part.type === "data-suggestions") suggestions = part.data.items;
    else if (part.type === "data-replace") replacement = part.data.text;
  }
  return { text: replacement ?? text, refs, cards, ids, suggestions };
}

function Avatar() {
  return (
    <span aria-hidden="true" className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
      <ChatIcon className="size-4" />
    </span>
  );
}

function Loader() {
  return (
    <div className="flex items-start gap-3" role="status" aria-label="מכינים תשובה">
      <Avatar />
      <span className="flex items-center gap-1 py-3" aria-hidden="true">
        {[0, 150, 300].map((delay) => (
          <span key={delay} className="size-2 animate-pulse rounded-full bg-muted" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </span>
    </div>
  );
}

function groupByChip(refs: string[], byRef: Map<string, EvidenceRef>) {
  const groups = new Map<string, EvidenceRef[]>();
  for (const ref of refs) {
    const item = byRef.get(ref);
    if (item) groups.set(item.chip, [...(groups.get(item.chip) ?? []), item]);
  }
  return [...groups].map(([chip, items]) => ({ chip, items }));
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
            <li key={item.ref}>{item.text} <span>({item.source})</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function deadlineLabel(card: ChatCard) {
  if (card.deadline === "unset" || !card.auctionAt) return "טרם פורסם מועד";
  const when = formatShortDateTime(card.auctionAt);
  return card.deadline === "passed" ? `המועד עבר (${when})` : `הגשה עד ${when}`;
}

function PropertyChatCard({ card }: { card: ChatCard }) {
  const facts = [card.typeLabel, card.rooms != null ? `${card.rooms} חדרים` : null, card.sizeSqm != null ? formatSqm(card.sizeSqm) : null]
    .filter(Boolean).join(" · ");
  return (
    <Link
      href={card.url}
      className="flex w-64 shrink-0 flex-col gap-1 rounded-xl border border-border bg-card p-3 text-start hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="line-clamp-2 text-body font-semibold text-title">{card.title}</span>
      <span className="text-meta text-muted">{card.address}, {card.city}</span>
      <span className="text-meta text-muted">{facts}</span>
      <span className="text-body text-foreground">{card.minPrice != null ? `מחיר מינימום ${formatShekel(card.minPrice)}` : "מחיר מינימום לא פורסם"}</span>
      <span className={`text-meta ${card.deadline === "passed" ? "text-warning-text" : "text-muted"}`}>{deadlineLabel(card)}</span>
    </Link>
  );
}

export function SiteChat() {
  const params = useSearchParams();
  const urlId = parseConversationId(params.get("c"));
  const conversationId = useChatSession(urlId);
  return <SiteChatSession key={conversationId} conversationId={conversationId} attachToUrl={!urlId} />;
}

function useChatSession(urlId: string | null) {
  const [session, setSession] = useState(() => ({
    draftId: crypto.randomUUID(),
    previousUrlId: urlId,
  }));
  const resolved = nextDraftConversationId(urlId, session.draftId, session.previousUrlId, () => crypto.randomUUID());
  if (resolved.draftId !== session.draftId || session.previousUrlId !== urlId) {
    setSession({ draftId: resolved.draftId, previousUrlId: urlId });
  }
  useLayoutEffect(() => {
    function onNew() {
      setSession({ draftId: crypto.randomUUID(), previousUrlId: null });
    }
    window.addEventListener(NEW_CHAT_REQUEST, onNew);
    return () => window.removeEventListener(NEW_CHAT_REQUEST, onNew);
  }, []);
  return resolved.conversationId;
}

function SiteChatSession({ conversationId, attachToUrl }: { conversationId: string; attachToUrl: boolean }) {
  const router = useRouter();
  const initialMessages = useMemo(() => getConversationStore().get(conversationId)?.messages ?? [], [conversationId]);
  const transport = useMemo(() => new DefaultChatTransport<SiteChatMessage>({
    api: "/api/chat",
    fetch: chatFetch,
    prepareSendMessagesRequest: ({ messages }) => {
      const turns = messages.flatMap((message): ChatTurn[] => {
        if (message.role === "user") return [{ role: "user", text: userText(message).trim() }];
        if (message.role !== "assistant") return [];
        const text = stripMarkers(answerOf(message).text);
        return text ? [{ role: "assistant", text }] : [];
      }).filter((turn) => turn.text).map((turn) => ({ ...turn, text: turn.text.slice(0, maxChars) })).slice(-maxHistory);
      const lastAnswer = messages.findLast((message) => message.role === "assistant");
      const propertyIds = lastAnswer ? answerOf(lastAnswer).ids.slice(0, 10) : [];
      return { body: { messages: turns, context: { propertyIds } } };
    },
  }), []);
  const { messages, sendMessage, regenerate, stop, status, error, clearError } = useChat<SiteChatMessage>({
    id: conversationId,
    messages: initialMessages,
    transport,
  });
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: "end", behavior: "smooth" }); }, [messages, status, error]);
  useEffect(() => {
    const title = titleFromMessages(messages);
    if (!title) return;
    const stored = getConversationStore().get(conversationId);
    if (!stored || !messagesEqual(stored.messages, messages)) {
      getConversationStore().upsert({ id: conversationId, title, updatedAt: Date.now(), messages });
    }
    if (attachToUrl) router.replace(chatPath(conversationId), { scroll: false });
  }, [messages, conversationId, attachToUrl, router]);
  const stopRef = useRef(stop);
  useEffect(() => { stopRef.current = stop; }, [stop]);
  useEffect(() => () => { void stopRef.current(); }, []);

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

  async function copy(message: SiteChatMessage) {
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

  const composer = (
    <form
      className="w-full space-y-2"
      onSubmit={(event) => { event.preventDefault(); ask(draft); }}
    >
      <label htmlFor="site-chat-question" className="sr-only">השאלה שלך</label>
      <div className="flex items-end gap-2 rounded-2xl border border-input bg-surface p-2 shadow-sm focus-within:ring-2 focus-within:ring-ring">
        <textarea
          id="site-chat-question"
          rows={1}
          maxLength={1000}
          placeholder="שאלו על הנכסים באתר, למשל: אילו דירות פתוחות להגשה בחיפה?"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              ask(draft);
            }
          }}
          className="block max-h-40 min-h-11 w-full resize-none bg-transparent px-2 py-2 text-body focus-visible:outline-none"
        />
        {status === "streaming" || status === "submitted"
          ? (
            <button type="button" aria-label="עצירה" title="עצירה" onClick={() => void stop()} className={`${iconButton} size-11 border border-input bg-card`}>
              <StopIcon className="size-4" />
            </button>
          )
          : (
            <button type="submit" aria-label="שליחה" title="שליחה" disabled={!draft.trim()} className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">
              <ArrowRightIcon className="size-5 -rotate-90" />
            </button>
          )}
      </div>
      <p className="text-center text-meta text-muted">התשובות מבוססות על הנתונים שמפורסמים באתר ואינן ייעוץ משפטי או שמאי. לפני הגשת הצעה יש לאמת מול הכונס ומסמכי המכר.</p>
    </form>
  );

  return (
    <div dir="rtl" className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 sm:px-6">
      {!started ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-10 text-center">
          <span className="inline-flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden="true">
            <ChatIcon className="size-6" />
          </span>
          <div className="space-y-2">
            <h1 className="text-h1 text-title">מה תרצו לדעת על הנכסים?</h1>
            <p className="text-body text-muted">אפשר לשאול על נכסים לפי עיר, סוג ומחיר, על מועדי ההגשה ועל המחיר ביחס לשמאות.</p>
          </div>
          {composer}
          <div className="flex flex-wrap justify-center gap-2">
            {siteSuggestions.map((question) => (
              <button key={question} type="button" className={pill} disabled={busy} onClick={() => ask(question)}>{question}</button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <h1 className="sr-only">צ׳אט על הנכסים</h1>
          <div role="log" aria-label="השיחה" aria-live="polite" className="flex-1 space-y-6 py-6">
            {messages.map((message, index) => {
              if (message.role === "user") {
                return (
                  <div key={message.id} className="flex justify-start">
                    <p className="wrap-anywhere max-w-xl rounded-2xl bg-primary px-4 py-2 text-body text-primary-foreground">{userText(message)}</p>
                  </div>
                );
              }
              const { text, refs, cards, suggestions } = answerOf(message);
              const isLast = index === messages.length - 1;
              const streaming = status === "streaming" && isLast;
              if (!text.trim() && streaming) return null;
              return (
                <div key={message.id} className="flex items-start gap-3">
                  <Avatar />
                  <div className="min-w-0 flex-1 space-y-3">
                    <Prose messageId={message.id} text={text} refs={refs} streaming={streaming} />
                    {cards.length > 0 && (
                      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2" aria-label="נכסים מהתשובה">
                        {cards.map((card) => <PropertyChatCard key={card.id} card={card} />)}
                      </div>
                    )}
                    {isLast && !busy && suggestions.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {suggestions.map((question) => (
                          <button key={question} type="button" className={pill} onClick={() => ask(question)}>{question}</button>
                        ))}
                      </div>
                    )}
                    {!streaming && text.trim() && (
                      <div className="flex items-center gap-1">
                        <IconButton label={copied === message.id ? "הועתק" : "העתקה"} onClick={() => void copy(message)}>
                          {copied === message.id ? <CheckIcon className="size-4" /> : <CopyIcon className="size-4" />}
                        </IconButton>
                        {isLast && !busy && (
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
                {failure?.status === 401
                  ? <Link className="text-body text-primary underline" href="/login?next=%2Fchat">התחברות לחשבון</Link>
                  : (
                    <IconButton label="ניסיון חוזר" onClick={() => { clearError(); void regenerate(); }}>
                      <RefreshIcon className="size-4" />
                    </IconButton>
                  )}
              </div>
            )}
            <div ref={end} />
          </div>
          <div className="sticky bottom-0 bg-background pb-3 pt-2">{composer}</div>
        </>
      )}
    </div>
  );
}
