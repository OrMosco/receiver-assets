import Link from "next/link";
import { CloseIcon, MapPinIcon } from "@/components/icons";
import type { ChatCard } from "@/lib/site-chat/inventory";

export function ContextChip({ subject, onDismiss }: { subject: ChatCard; onDismiss: () => void }) {
  return (
    <div className="mb-2 flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface ps-3 pe-1 text-meta">
      <MapPinIcon className="size-4 shrink-0 text-muted" />
      <span className="shrink-0 text-muted">שואלים על:</span>
      <Link href={subject.url} className="min-w-0 flex-1 truncate text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {subject.title}
      </Link>
      <button type="button" aria-label="הסרת ההקשר" title="הסרת ההקשר" onClick={onDismiss}
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-tint hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <CloseIcon className="size-4" />
      </button>
    </div>
  );
}
