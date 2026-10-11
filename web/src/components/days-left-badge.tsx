import { daysLeftLabel } from "@/lib/labels";

export function DaysLeftBadge({ days }: { days: number }) {
  const tone =
    days < 0
      ? "bg-line text-muted"
      : days <= 7
        ? "bg-danger text-white"
        : days <= 14
          ? "bg-warn text-white"
          : "bg-pine text-white";

  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}>
      {daysLeftLabel(days)}
    </span>
  );
}
