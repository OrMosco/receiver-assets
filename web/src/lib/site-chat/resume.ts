import { chatPath, type ConversationMeta } from "@/lib/site-chat/conversations";

/** Resume conversations updated within the last seven days. */
export const RESUME_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function lastConversation(list: readonly ConversationMeta[], now?: number, windowMs = RESUME_WINDOW_MS): ConversationMeta | null {
  let latest: ConversationMeta | null = null;
  for (const item of list) {
    if (!latest || item.updatedAt > latest.updatedAt) latest = item;
  }
  return latest && (now ?? Date.now()) - latest.updatedAt <= windowMs ? latest : null;
}

/** Where an "ask the agent" entry point should go. `/chat` (blank thread) when there is nothing to resume. */
export function chatEntryHref(list: readonly ConversationMeta[], now?: number, windowMs = RESUME_WINDOW_MS): string {
  const last = lastConversation(list, now, windowMs);
  return last ? chatPath(last.id) : "/chat";
}
