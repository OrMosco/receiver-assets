import { ArrowRightIcon, StopIcon } from "@/components/icons";
import { useEffect, useRef } from "react";
import { Button } from "@/components/button";

type Props = { draft: string; setDraft: (text: string) => void; ask: (text: string) => void; busy: boolean; stop: () => void };

export function ChatComposer({ draft, setDraft, ask, busy, stop }: Props) {
  const input = useRef<HTMLTextAreaElement>(null);
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy && window.matchMedia("(pointer: fine)").matches) {
      input.current?.focus({ preventScroll: true });
    }
    wasBusy.current = busy;
  }, [busy]);

  return (
    <form
      className="w-full space-y-2"
      onSubmit={(event) => { event.preventDefault(); ask(draft); }}
    >
      <label htmlFor="site-chat-question" className="sr-only">השאלה שלך</label>
      <div className="flex items-end gap-2 rounded-2xl border border-primary/30 bg-surface p-2 shadow-sm ring-1 ring-primary/15 focus-within:ring-2 focus-within:ring-ring">
        <textarea
          id="site-chat-question"
          ref={input}
          rows={1}
          maxLength={1000}
          placeholder="שאלו על הנכסים באתר…"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              ask(draft);
            }
          }}
          className="field-sizing-content block max-h-40 min-h-11 w-full resize-none bg-transparent px-2 py-2 text-body focus-visible:outline-none"
        />
        {busy
          ? (
            <Button type="button" aria-label="עצירה" title="עצירה" onClick={() => void stop()} className="size-11 min-h-11 shrink-0 rounded-full">
              <StopIcon className="size-4" />
            </Button>
          )
          : (
            <Button type="submit" aria-label="שליחה" title="שליחה" disabled={!draft.trim()} className="size-11 min-h-11 shrink-0 rounded-full">
              <ArrowRightIcon className="size-5 -rotate-90" />
            </Button>
          )}
      </div>
    </form>
  );
}
