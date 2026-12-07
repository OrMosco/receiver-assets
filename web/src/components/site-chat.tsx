"use client";

import { Button } from "@/components/button";
import { EmptyHero, SuggestionPills } from "@/components/chat/empty-hero";
import { useFlip } from "@/components/chat/use-flip";
import { useStickToBottom } from "@/components/chat/use-stick-to-bottom";
import { IconButton } from "@/components/chat/icon-button";
import { ChatAvatar } from "@/components/chat/chat-avatar";
import { useThinking } from "@/components/chat/use-thinking";
import { ThinkingChip } from "@/components/chat/thinking-chip";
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
import { ResultsBlock } from "@/components/chat/results-block";
import { ChevronDownIcon, RefreshIcon } from "@/components/icons";
import type { ChatTurn, EvidenceRef } from "@/lib/property-agent/chat-types";
import { withoutFindingTags } from "@/lib/site-chat/findings";
import { ChatProse } from "@/components/chat/chat-prose";
import { stripMarkers } from "@/lib/property-agent/citations";
import { chatPath, messagesEqual, NEW_CHAT_REQUEST, nextDraftConversationId, parseConversationId, titleFromMessages } from "@/lib/site-chat/conversations";
import type { ChatCard } from "@/lib/site-chat/inventory";
import { ContextChip } from "@/components/chat/context-chip";
import { subjectOf, contextIds } from "@/lib/site-chat/subject";
import { siteSuggestions, subjectSuggestions } from "@/lib/site-chat/rules";
import type { SiteChatMessage } from "@/lib/site-chat/types";

const enter = "motion-safe:transition motion-safe:duration-200 motion-safe:ease-out motion-safe:starting:translate-y-2 motion-safe:starting:opacity-0";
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
        const text = stripMarkers(withoutFindingTags(answerOf(message).text));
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
  const thinking = useThinking();
  const { messages, sendMessage, regenerate, stop, status, error, clearError } = useChat<SiteChatMessage>({
    id: conversationId,
    messages: initialMessages,
    transport,
    onData(part) {
      if (part.type === "data-status") thinking.receive(part.data);
    },
    onFinish({ message, isError, isAbort, isDisconnect }) {
      thinking.finish(message.id, !isError && !isAbort && !isDisconnect);
    },
  });
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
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
  useLayoutEffect(() => {
    if (status === "streaming" && lastAnswerText) thinking.firstText();
  }, [status, lastAnswerText, thinking]);
  const started = messages.length > 0 || error !== undefined;

  const { end, atBottom, scrollToEnd } = useStickToBottom(started, messages, status, error);
  const { ref: composerRef, capture } = useFlip(started);

  function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    capture();
    if (started) scrollToEnd();
    clearError();
    setDraft("");
    thinking.begin();
    void sendMessage({ text: question.slice(0, 1000) }, { body: { dismissedId } });
  }

  function retry() {
    clearError();
    thinking.begin();
    void regenerate({ body: { dismissedId } });
  }

  async function copy(message: SiteChatMessage) {
    try {
      await navigator.clipboard.writeText(stripMarkers(withoutFindingTags(answerOf(message).text)));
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
      {!started ? <EmptyHero title={subject ? `מה תרצו לדעת על ${subject.title}?` : undefined} /> : (
        <>
          <h1 className="sr-only">צ׳אט על הנכסים</h1>
          <div role="log" aria-label="השיחה" aria-live="polite" className="flex-1 space-y-6 py-6">
            {messages.map((message, index) => {
              const animation = index >= initialMessages.length ? enter : "";
              if (message.role === "user") {
                return (
                  <div key={message.id} className={`flex justify-start ${animation}`}>
                    <p className="wrap-anywhere max-w-xl rounded-2xl bg-primary px-4 py-2 text-body text-primary-foreground">{userText(message)}</p>
                  </div>
                );
              }
              const { text, refs, cards } = answerOf(message);
              const isLast = index === messages.length - 1;
              const streaming = status === "streaming" && isLast;
              if (!text.trim() && streaming) return null;
              return (
                <div key={message.id} className={`flex items-start gap-3 ${animation}`}>
                  <ChatAvatar />
                  <div className="min-w-0 flex-1 space-y-3">
                    {!streaming && thinking.summaries[message.id] && <ThinkingChip summary={thinking.summaries[message.id]} />}
                    <ChatProse messageId={message.id} text={text} refs={refs} streaming={streaming} cards={cards} />
                    <ResultsBlock cards={cards} />
                    {!streaming && text.trim() && (
                      <MessageActions copied={copied === message.id} copy={() => void copy(message)} retry={isLast && !busy ? retry : undefined} />
                    )}
                  </div>
                </div>
              );
            })}
            {showLoader && <ChatStatusLine label={thinking.label} />}
            {failureMessage && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3">
                <p className="text-body text-warning-text">{failureMessage}</p>
                {failure?.status === 401
                  ? <Link className="text-body text-primary underline" href="/login?next=%2Fchat">התחברות לחשבון</Link>
                  : (
                    <IconButton label="ניסיון חוזר" onClick={retry}>
                      <RefreshIcon className="size-4" />
                    </IconButton>
                  )}
              </div>
            )}
            <div ref={end} className="scroll-mb-40" />
          </div>
        </>
      )}
      <div ref={composerRef} className={started
        ? "sticky bottom-0 space-y-2 bg-linear-to-t from-background via-background to-transparent pb-sheet-safe pt-6"
        : "mb-auto space-y-4 pb-10 pt-6"}>
        {started && !atBottom && (
          <div className="absolute inset-x-0 -top-10 flex justify-center">
            <Button variant="secondary" aria-label="לתחתית השיחה" onClick={() => scrollToEnd(true)} className="size-10 rounded-full shadow-sm">
              <ChevronDownIcon className="size-4" />
            </Button>
          </div>
        )}
        {composer}
        {!started && <SuggestionPills items={subject ? subjectSuggestions : siteSuggestions} busy={busy} ask={ask} />}
        <p className="text-center text-caption text-muted">התשובות מבוססות על הנתונים שמפורסמים באתר ואינן ייעוץ משפטי או שמאי. לפני הגשת הצעה יש לאמת מול הכונס ומסמכי המכר.</p>
      </div>
    </div>
  );
}
