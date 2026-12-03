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
  suggestions?: string[];
  facts?: unknown[];
  message?: string;
};
type Turn = { question: string; answer: Answer };
type Failure = { message: string; needsLogin?: boolean };

function hasAnswer(body: Answer) {
  return Boolean(
    (typeof body.text === "string" && body.text.trim())
    || (typeof body.message === "string" && body.message.trim())
    || body.suggestions?.length
    || body.facts?.length,
  );
}

export function PropertyAgentChat({ propertyId }: { propertyId: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function ask(text: string) {
    const question = text.trim();
    if (!question || active.current) return;
    const request = new AbortController();
    active.current = request;
    setDraft(question);
    setFailure(null);
    setPending(true);
    try {
      const response = await fetch(`/api/properties/${propertyId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, previousQuestions: turns.slice(-3).map((turn) => turn.question) }),
        signal: request.signal,
      });
      const body = await response.json();
      if (!response.ok && typeof body?.error === "string") {
        setFailure({ message: body.error, needsLogin: response.status === 401 });
        return;
      }
      if (!response.ok || body?.propertyId !== propertyId || !hasAnswer(body)) {
        throw new Error("Invalid chat response");
      }
      setTurns((previous) => [...previous, { question, answer: body }]);
      setDraft("");
    } catch {
      if (!request.signal.aborted) {
        setFailure({ message: "לא הצלחנו לקבל תשובה כרגע. השאלה נשמרה כאן ואפשר לנסות שוב." });
      }
    } finally {
      active.current = null;
      if (!request.signal.aborted) setPending(false);
    }
  }

  return (
    <details className="rounded-2xl border border-border bg-card p-5 sm:p-6" id="property-chat" dir="rtl">
      <summary className="cursor-pointer rounded-lg text-h2 text-title focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChatIcon className="mx-1 inline size-5 text-primary" /> שאלו על הנכס
      </summary>
      {turns.length === 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {suggestedQuestions.map((question) => (
            <Button key={question} variant="secondary" disabled={pending} onClick={() => ask(question)} className="min-h-11 px-3">
              {question}
            </Button>
          ))}
        </div>
      )}
      <div role="log" aria-label="השיחה על הנכס" className="space-y-4">
        {turns.map(({ question, answer }, index) => (
          <div key={index} className="mt-4 space-y-3 border-t border-border pt-4">
            <h3 className="wrap-anywhere text-h3 text-title">{question}</h3>
            {answer.text && <p className="text-body leading-7 whitespace-pre-line">{answer.text}</p>}
            {!answer.text && answer.message && <p className="text-body leading-7">{answer.message}</p>}
            {answer.sources && <p className="text-meta text-muted">{answer.sources}</p>}
            {answer.suggestions?.length ? (
              <div className="flex flex-wrap gap-2">
                {answer.suggestions.map((suggestion) => (
                  <Button key={suggestion} variant="secondary" disabled={pending} onClick={() => ask(suggestion)} className="min-h-11 px-3">
                    {suggestion}
                  </Button>
                ))}
              </div>
            ) : null}
            {answer.sources && (
              <p className="text-meta text-muted">המידע מיועד לבדיקה ראשונית בלבד ואינו ייעוץ משפטי או שמאי. לפני הגשת הצעה יש לאמת את הפרטים במסמכי המכר ועם איש מקצוע.</p>
            )}
          </div>
        ))}
      </div>
      <form className="mt-4 space-y-2" onSubmit={(event) => { event.preventDefault(); void ask(draft); }}>
        <label htmlFor="property-chat-question" className="block text-label text-title">
          {turns.length ? "שאלת המשך על הנכס" : "השאלה שלך על הנכס"}
        </label>
        <textarea
          id="property-chat-question"
          rows={2}
          maxLength={1000}
          readOnly={pending}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="block w-full resize-y rounded-lg border border-input bg-surface px-3 py-2 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" className="min-h-11 px-4" disabled={pending || !draft.trim()}>שליחה</Button>
          <span role="status" className="text-meta text-muted">{pending ? "בודקים את מקורות המידע…" : ""}</span>
        </div>
      </form>
      {failure && (
        <div className="mt-3 space-y-2">
          <p role="alert" className="text-body text-warning-text">{failure.message}</p>
          {failure.needsLogin && (
            <Link className={buttonClass("secondary")} href={`/login?next=${encodeURIComponent(`/properties/${propertyId}`)}`}>התחברות לחשבון</Link>
          )}
        </div>
      )}
    </details>
  );
}
