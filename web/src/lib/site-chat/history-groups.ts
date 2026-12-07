import type { ConversationMeta } from "@/lib/site-chat/conversations";

export type HistoryGroupKey = "today" | "yesterday" | "earlier";
export type HistoryGroup = { key: HistoryGroupKey; label: string; items: ConversationMeta[] };

const labels: Record<HistoryGroupKey, string> = { today: "היום", yesterday: "אתמול", earlier: "קודם" };
const dayFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit",
});

/** "2026-12-06" in Israel time. */
export function dayKey(ms: number): string {
  return dayFormat.format(new Date(ms));
}

/** Calendar subtraction on the key itself: immune to 23h/25h days. */
export function previousDayKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Newest first. Empty groups are omitted. */
export function groupConversations(list: readonly ConversationMeta[], now = Date.now()): HistoryGroup[] {
  const today = dayKey(now);
  const yesterday = previousDayKey(today);
  const keys = ["today", "yesterday", "earlier"] as const;
  const buckets: Record<HistoryGroupKey, ConversationMeta[]> = { today: [], yesterday: [], earlier: [] };
  for (const item of [...list].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const key = dayKey(item.updatedAt);
    const group = key === today ? "today" : key === yesterday ? "yesterday" : "earlier";
    buckets[group].push(item);
  }
  return keys
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, label: labels[key], items: buckets[key] }));
}
