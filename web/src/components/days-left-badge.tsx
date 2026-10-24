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
  dense = false,
}: {
  days: number | null;
  className?: string;
  /** Side-card image: full countdown sentence, one line, sized for a third of the card. */
  dense?: boolean;
}) {
  const label = auctionCountdownLabel(days);
  return (
    <span
      title={label}
      className={`inline-flex max-w-full items-center rounded-full border border-border/50 bg-card/95 text-foreground shadow-sm backdrop-blur-sm ${
        dense ? "h-5 gap-0.5 px-1 text-micro" : "h-6 gap-1.5 px-2.5 text-badge"
      } ${className}`}
    >
      <span className={`shrink-0 rounded-full ${dense ? "h-1 w-1" : "h-1.5 w-1.5"} ${dotClass(days)}`} aria-hidden />
      <span className={dense ? "whitespace-nowrap" : "max-w-37.5 truncate"}>{label}</span>
    </span>
  );
}
