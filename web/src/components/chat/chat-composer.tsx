import { ArrowRightIcon, StopIcon } from "@/components/icons";
import { iconButtonClass } from "./icon-button";

type Props = { draft: string; setDraft: (text: string) => void; ask: (text: string) => void; busy: boolean; stop: () => void };

export function ChatComposer({ draft, setDraft, ask, busy, stop }: Props) {
  return (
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
        {busy
          ? (
            <button type="button" aria-label="עצירה" title="עצירה" onClick={() => void stop()} className={`${iconButtonClass} size-11 rounded-full border border-input bg-card`}>
              <StopIcon className="size-4" />
            </button>
          )
          : (
            <button type="submit" aria-label="שליחה" title="שליחה" disabled={!draft.trim()} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">
              <ArrowRightIcon className="size-5 -rotate-90" />
            </button>
          )}
      </div>
      <p className="text-center text-meta text-muted">התשובות מבוססות על הנתונים שמפורסמים באתר ואינן ייעוץ משפטי או שמאי. לפני הגשת הצעה יש לאמת מול הכונס ומסמכי המכר.</p>
    </form>
  );
}
