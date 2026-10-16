import { auctionCountdownLabel } from "@/lib/labels";

function dotClass(days: number | null): string {
  if (days === null || days < 0) return "bg-input";
  if (days <= 7) return "bg-destructive";
  if (days <= 14) return "bg-warning";
  return "bg-success";
}

/** Whole days until `auction_at`. `days_left` is record expiry and is not shown here. */
export function AuctionCountdownBadge({
  days,
  className = "",
}: {
  days: number | null;
  className?: string;
}) {
  const label = auctionCountdownLabel(days);
  return (
    <span
      title={label}
      className={`inline-flex h-6 max-w-full items-center gap-1.5 rounded-full border border-border/50 bg-card/95 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-sm ${className}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass(days)}`} aria-hidden />
      <span className="max-w-37.5 truncate">{label}</span>
    </span>
  );
}
