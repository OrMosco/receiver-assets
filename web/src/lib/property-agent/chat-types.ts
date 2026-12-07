import type { EvidenceTool } from "@/lib/property-agent/evidence";
import type { UIMessage } from "ai";

/** One numbered evidence item sent to the client so [E#] markers can render as tags. */
export type EvidenceRef = {
  ref: string;
  href?: string | null;
  chip: string;
  id: string;
  text: string;
  source: string;
  kind: "fact" | "estimate" | "interpretation" | "missing";
  tool: EvidenceTool;
};

export type PropertyChatData = {
  evidence: { refs: EvidenceRef[] };
  /** Authoritative text that replaces whatever was streamed (used when validation fails). */
  replace: { text: string };
};

export type PropertyChatMessage = UIMessage<never, PropertyChatData>;

export type ChatTurn = { role: "user" | "assistant"; text: string };
