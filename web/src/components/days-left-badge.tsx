import { daysLeftLabel } from "@/lib/labels";

export function daysLeftDot(days: number): string {
  if (days < 0) return "#8e929a";
  if (days <= 7) return "#e7000b";
  if (days <= 14) return "#f59e0b";
  return "#00852c";
}

export function DaysLeftBadge({ days, className = "" }: { days: number; className?: string }) {
  const label = daysLeftLabel(days);
  return (
    <span
      title={label}
      className={`inline-flex h-6 max-w-full items-center gap-1.5 rounded-full border border-border/50 bg-card/95 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-sm ${className}`}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: daysLeftDot(days) }} aria-hidden />
      <span className="max-w-[150px] truncate">{label}</span>
    </span>
  );
}
