import type { UIMessage } from "ai";
import type { EvidenceRef } from "@/lib/property-agent/chat-types";
import type { ChatCard } from "@/lib/site-chat/inventory";

export type ChatStatusKey = "planning" | "searching" | "reading_property" | "checking_price" | "writing";
export type ChatStatus = { key: ChatStatusKey; detail?: string };

export type SiteChatData = {
  /** Transient progress for this request only. */
  status: ChatStatus;
  evidence: { refs: EvidenceRef[] };
  /** Authoritative text that replaces the streamed text when validation fails. */
  replace: { text: string };
  cards: { items: ChatCard[] };
  /** Echoed back by the client on the next turn so follow-ups ("והמחיר שלהם?") resolve. Re-validated by the server. */
  context: { propertyIds: string[] };
  suggestions: { items: string[] };
};

export type SiteChatMessage = UIMessage<never, SiteChatData>;
