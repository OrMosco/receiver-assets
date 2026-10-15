import { auctionCountdownLabel } from "@/lib/labels";

export function auctionDot(days: number | null): string {
  if (days === null || days < 0) return "#8e929a";
  if (days <= 7) return "#e7000b";
  if (days <= 14) return "#f59e0b";
  return "#00852c";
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
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: auctionDot(days) }} aria-hidden />
      <span className="max-w-[150px] truncate">{label}</span>
    </span>
  );
}
