import { ChevronDownIcon } from "@/components/icons";
import { thinkingDurationLabel } from "@/lib/site-chat/status";
import type { ThinkingSummary } from "./use-thinking";

export function ThinkingChip({ summary }: { summary: ThinkingSummary }) {
  return (
    <details className="group text-meta text-muted">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {thinkingDurationLabel(summary.seconds)}
        <ChevronDownIcon className="size-4 group-open:rotate-180 motion-safe:transition-transform" />
      </summary>
      <ol className="ms-4 list-disc space-y-1 py-2">
        {summary.steps.map((step, index) => <li key={index}>{step}</li>)}
      </ol>
    </details>
  );
}
