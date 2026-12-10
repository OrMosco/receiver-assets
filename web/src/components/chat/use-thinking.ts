import { useEffect, useRef, useState } from "react";
import { defaultStatusLabel, slowStatusLabel, statusLabel } from "@/lib/site-chat/status";
import type { ChatStatus } from "@/lib/site-chat/types";

export type ThinkingSummary = { seconds: number; steps: string[] };
type Run = { started: number; ended?: number; fromServer: boolean; steps: string[] };

export function useThinking() {
  const run = useRef<Run | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [label, setLabel] = useState(defaultStatusLabel);
  const [summaries, setSummaries] = useState<Record<string, ThinkingSummary>>({});
  useEffect(() => () => clearTimeout(timer.current), []);

  function show(step: string) {
    const current = run.current;
    if (!current || current.ended !== undefined || current.steps.at(-1) === step) return;
    current.steps.push(step);
    setLabel(step);
    clearTimeout(timer.current);
    if (step !== slowStatusLabel) timer.current = setTimeout(() => show(slowStatusLabel), 8000);
  }

  function begin() {
    run.current = { started: performance.now(), fromServer: false, steps: [] };
    show(defaultStatusLabel);
  }

  function receive(status: ChatStatus) {
    if (!run.current) return;
    run.current.fromServer = true;
    show(statusLabel(status));
  }

  function firstText() {
    if (run.current && run.current.ended === undefined) run.current.ended = performance.now();
    clearTimeout(timer.current);
  }

  function finish(messageId: string, successful: boolean) {
    const current = run.current;
    clearTimeout(timer.current);
    run.current = null;
    if (!current || !current.fromServer || !successful) return;
    const elapsed = (current.ended ?? performance.now()) - current.started;
    if (elapsed < 400) return;
    const summary = { seconds: Math.max(1, Math.round(elapsed / 1000)), steps: current.steps };
    setSummaries(previous => ({ ...previous, [messageId]: summary }));
  }

  return { begin, receive, firstText, finish, label, summaries };
}
