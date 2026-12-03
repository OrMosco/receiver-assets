"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button, buttonClass } from "@/components/button";
import { ChatIcon } from "@/components/icons";
import { suggestedQuestions } from "@/lib/property-agent/reply";

type Answer = {
  propertyId: string;
  text?: string;
  sources?: string;
  sourceItems?: string[];
  suggestions?: string[];
  facts?: unknown[];
  message?: string;
};
type Turn = { question: string; answer: Answer };
type Failure = { message: string; question?: string; needsLogin?: boolean };

const pill = "min-h-11 rounded-full border border-border bg-surface px-4 text-chip text-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

function hasAnswer(body: Answer) {
  return Boolean(
    (typeof body.text === "string" && body.text.trim())
    || (typeof body.message === "string" && body.message.trim())
    || body.suggestions?.length
    || body.facts?.length,
  );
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

export function PropertyAgentChat({ propertyId }: { propertyId: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const active = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { end.current?.scrollIntoView?.({ block: "nearest" }); }, [turns, pending]);

  async function ask(text: string) {
    const question = text.trim();
    if (!question || active.current) return;
    const request = new AbortController();
    active.current = request;
    setFailure(null);
    setPendingQuestion(question);
    setPending(true);
    setDraft("");
    try {
      const response = await fetch(`/api/properties/${propertyId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, previousQuestions: turns.slice(-3).map((turn) => turn.question) }),
        signal: request.signal,
      });
      const body = await response.json();
      if (!response.ok && typeof body?.error === "string") {
        setFailure({ message: body.error, question, needsLogin: response.status === 401 });
        return;
      }
      if (!response.ok || body?.propertyId !== propertyId || !hasAnswer(body)) {
        throw new Error("Invalid chat response");
      }
      setTurns((previous) => [...previous, { question, answer: body }]);
    } catch {
      if (!request.signal.aborted) {
        setFailure({ message: "לא הצלחנו לקבל תשובה כרגע.", question });
      }
    } finally {
      active.current = null;
      if (!request.signal.aborted) setPending(false);
    }
  }

  async function copy(index: number, answer: Answer) {
    const value = [answer.text, answer.sources].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(value);
      setCopied(index);
      setTimeout(() => setCopied((current) => (current === index ? null : current)), 1500);
    } catch {
      // Clipboard can be unavailable; the text stays selectable.
    }
  }

  const started = turns.length > 0 || pending || failure !== null;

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
        {turns.map(({ question, answer }, index) => (
          <div key={index} className="space-y-3">
            <div className="flex justify-start">
              <p className="wrap-anywhere max-w-md rounded-2xl bg-primary px-4 py-2 text-body text-primary-foreground">{question}</p>
            </div>
            <div className="flex items-start gap-2">
              <Avatar />
              <div className="min-w-0 flex-1 space-y-2">
                {(answer.text || answer.message) && (
                  <p className="text-body leading-7 whitespace-pre-line">{answer.text ?? answer.message}</p>
                )}
                {answer.sourceItems?.length ? (
                  <ul className="flex flex-wrap items-center gap-1.5" aria-label="מקורות">
                    {answer.sourceItems.map((item) => (
                      <li key={item} className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-meta text-muted">{item}</li>
                    ))}
                  </ul>
                ) : null}
                {answer.suggestions?.length ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {answer.suggestions.map((suggestion) => (
                      <button key={suggestion} type="button" className={pill} disabled={pending} onClick={() => ask(suggestion)}>{suggestion}</button>
                    ))}
                  </div>
                ) : null}
                {answer.sources && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => copy(index, answer)} className="text-meta text-muted underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {copied === index ? "הועתק" : "העתקה"}
                    </button>
                    <span className="text-meta text-muted">המידע לבדיקה ראשונית בלבד ואינו ייעוץ משפטי או שמאי. לפני הגשת הצעה יש לאמת את הפרטים במסמכי המכר.</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
        {pending && (
          <div className="space-y-3">
            <div className="flex justify-start">
              <p className="wrap-anywhere max-w-md rounded-2xl bg-primary px-4 py-2 text-body text-primary-foreground">{pendingQuestion}</p>
            </div>
            <Loader />
          </div>
        )}
        {failure && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3">
            <p className="text-body text-warning-text">{failure.message}</p>
            {failure.question && !failure.needsLogin && (
              <Button variant="secondary" className="min-h-11 px-4" disabled={pending} onClick={() => ask(failure.question!)}>ניסיון חוזר</Button>
            )}
            {failure.needsLogin && (
              <Link className={buttonClass("secondary")} href={`/login?next=${encodeURIComponent(`/properties/${propertyId}`)}`}>התחברות לחשבון</Link>
            )}
          </div>
        )}
        <div ref={end} />
      </div>

      {!started && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {suggestedQuestions.map((question) => (
            <button key={question} type="button" className={pill} disabled={pending} onClick={() => ask(question)}>{question}</button>
          ))}
        </div>
      )}

      <form
        className={`mt-4 space-y-2 ${started ? "sticky bottom-0 -mx-5 border-t border-border bg-card px-5 pb-1 pt-3 sm:-mx-6 sm:px-6" : ""}`}
        onSubmit={(event) => { event.preventDefault(); void ask(draft); }}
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
                void ask(draft);
              }
            }}
            className="block w-full resize-none rounded-lg border border-input bg-surface px-3 py-2 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="submit" className="min-h-11 px-4" disabled={pending || !draft.trim()}>שליחה</Button>
        </div>
      </form>
    </details>
  );
}
