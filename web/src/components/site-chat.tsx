"use client";

import { IconButton } from "@/components/chat/icon-button";
import { ChatAvatar } from "@/components/chat/chat-avatar";
import { ChatStatusLine } from "@/components/chat/chat-status-line";
import { ChatComposer } from "@/components/chat/chat-composer";
import { MessageActions } from "@/components/chat/message-actions";
import { chatFetch, ChatRequestError } from "@/lib/site-chat/request";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isTextUIPart } from "ai";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getConversationStore, useChatHydrated } from "@/components/conversation-store";
import { ChatIcon, RefreshIcon } from "@/components/icons";
import { formatShekel, formatShortDateTime, formatSqm } from "@/lib/format";
import type { ChatTurn, EvidenceRef } from "@/lib/property-agent/chat-types";
import { splitCited, stripMarkers } from "@/lib/property-agent/citations";
import { chatPath, messagesEqual, NEW_CHAT_REQUEST, nextDraftConversationId, parseConversationId, titleFromMessages } from "@/lib/site-chat/conversations";
import type { ChatCard } from "@/lib/site-chat/inventory";
import { ContextChip } from "@/components/chat/context-chip";
import { subjectOf, contextIds } from "@/lib/site-chat/subject";
import { siteSuggestions, subjectSuggestions } from "@/lib/site-chat/rules";
import type { SiteChatMessage } from "@/lib/site-chat/types";

const pill = "min-h-11 rounded-full border border-border bg-surface px-4 text-chip text-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";
const maxHistory = 20;
const maxChars = 1500;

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
      className="flex w-64 shrink-0 flex-col gap-1 rounded-2xl border border-border bg-card p-3 text-start hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="line-clamp-2 text-body font-semibold text-title">{card.title}</span>
      <span className="text-meta text-muted">{card.address}, {card.city}</span>
      <span className="text-meta text-muted">{facts}</span>
      <span className="text-body text-foreground">{card.minPrice != null ? `מחיר מינימום ${formatShekel(card.minPrice)}` : "מחיר מינימום לא פורסם"}</span>
      <span className={`text-meta ${card.deadline === "passed" ? "text-warning-text" : "text-muted"}`}>{deadlineLabel(card)}</span>
    </Link>
  );
}

export function SiteChat({ focus = null }: { focus?: ChatCard | null }) {
  const params = useSearchParams();
  const urlId = parseConversationId(params.get("c"));
  const conversationId = useChatSession(urlId);
  const hydrated = useChatHydrated();
  if (urlId && !hydrated) return <p role="status" className="p-4 text-body text-muted">טוענים את הצ׳אט…</p>;
  return <SiteChatSession key={conversationId} conversationId={conversationId} focus={focus} attachToUrl={!urlId} />;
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

function SiteChatSession({ conversationId, attachToUrl, focus }: { conversationId: string; attachToUrl: boolean; focus: ChatCard | null }) {
  const initialMessages = useMemo(() => getConversationStore().get(conversationId)?.messages ?? [], [conversationId]);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [initialFocus] = useState(focus);
  const transport = useMemo(() => new DefaultChatTransport<SiteChatMessage>({
    api: "/api/chat",
    fetch: chatFetch,
    prepareSendMessagesRequest: ({ messages, body }) => {
      const turns = messages.flatMap((message): ChatTurn[] => {
        if (message.role === "user") return [{ role: "user", text: userText(message).trim() }];
        if (message.role !== "assistant") return [];
        const text = stripMarkers(answerOf(message).text);
        return text ? [{ role: "assistant", text }] : [];
      }).filter((turn) => turn.text).map((turn) => ({ ...turn, text: turn.text.slice(0, maxChars) })).slice(-maxHistory);
      const lastAnswer = messages.findLast((message) => message.role === "assistant");
      const answer = lastAnswer ? answerOf(lastAnswer) : null;
      const subject = subjectOf(answer, initialFocus);
      const dismissed = body?.dismissedId === (lastAnswer?.id ?? "initial");
      const propertyIds = contextIds(subject, dismissed, answer?.ids ?? []);
      return { body: { messages: turns, context: { propertyIds } } };
    },
  }), [initialFocus]);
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
    if (attachToUrl) window.history.replaceState(null, "", chatPath(conversationId));
  }, [messages, conversationId, attachToUrl]);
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
    void sendMessage({ text: question.slice(0, 1000) }, { body: { dismissedId } });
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

  const lastAnswer = messages.findLast(message => message.role === "assistant" && message.parts.some(part => part.type === "data-context"));
  const answerId = lastAnswer?.id ?? "initial";
  const subject = dismissedId === answerId ? null : subjectOf(lastAnswer ? answerOf(lastAnswer) : null, initialFocus);
  const composer = (
    <div className="w-full">
      {subject && <ContextChip subject={subject} onDismiss={() => setDismissedId(answerId)} />}
      <ChatComposer draft={draft} setDraft={setDraft} ask={ask} busy={busy} stop={stop} />
    </div>
  );

  return (
    <div dir="rtl" className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 sm:px-6">
      {!started ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-10 text-center">
          <span className="inline-flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden="true">
            <ChatIcon className="size-6" />
          </span>
          <div className="space-y-2">
            <h1 className="text-h1 text-title">{subject ? `מה תרצו לדעת על ${subject.title}?` : "מה תרצו לדעת על הנכסים?"}</h1>
            <p className="text-body text-muted">אפשר לשאול על נכסים לפי עיר, סוג ומחיר, על מועדי ההגשה ועל המחיר ביחס לשמאות.</p>
          </div>
          {composer}
          <div className="flex flex-wrap justify-center gap-2">
            {(subject ? subjectSuggestions : siteSuggestions).map((question) => (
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
              const { text, refs, cards } = answerOf(message);
              const isLast = index === messages.length - 1;
              const streaming = status === "streaming" && isLast;
              if (!text.trim() && streaming) return null;
              return (
                <div key={message.id} className="flex items-start gap-3">
                  <ChatAvatar />
                  <div className="min-w-0 flex-1 space-y-3">
                    <Prose messageId={message.id} text={text} refs={refs} streaming={streaming} />
                    {cards.length > 0 && (
                      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2" aria-label="נכסים מהתשובה">
                        {cards.map((card) => <PropertyChatCard key={card.id} card={card} />)}
                      </div>
                    )}
                    {!streaming && text.trim() && (
                      <MessageActions copied={copied === message.id} copy={() => void copy(message)} retry={isLast && !busy ? () => { clearError(); void regenerate({ body: { dismissedId } }); } : undefined} />
                    )}
                  </div>
                </div>
              );
            })}
            {showLoader && <ChatStatusLine />}
            {failureMessage && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3">
                <p className="text-body text-warning-text">{failureMessage}</p>
                {failure?.status === 401
                  ? <Link className="text-body text-primary underline" href="/login?next=%2Fchat">התחברות לחשבון</Link>
                  : (
                    <IconButton label="ניסיון חוזר" onClick={() => { clearError(); void regenerate({ body: { dismissedId } }); }}>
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
