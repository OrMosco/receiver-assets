import type { ChatStatus } from "@/lib/site-chat/types";

export const slowStatusLabel = "זה לוקח קצת יותר מהרגיל…";
export const defaultStatusLabel = "חושב על השאלה…";

export function statusLabel(status: ChatStatus | null | undefined): string {
  switch (status?.key) {
    case "searching": return status.detail ? `מחפש נכסים ב${status.detail}…` : "מחפש נכסים…";
    case "reading_property": return "קורא את פרטי הנכס…";
    case "checking_price": return "בודק את המחיר מול השמאות…";
    case "writing": return "כותב תשובה…";
    case "planning":
    default: return defaultStatusLabel;
  }
}

export function thinkingDurationLabel(seconds: number): string {
  return seconds <= 1 ? "חשיבה במשך שנייה אחת" : `חשיבה במשך ${seconds} שניות`;
}
