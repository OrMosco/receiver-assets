import { isPropertyHref } from "@/lib/site-chat/findings";
import { z } from "zod";
import type { EvidenceRef } from "@/lib/property-agent/chat-types";
import type { ChatCard } from "@/lib/site-chat/inventory";
import type { SiteChatMessage } from "@/lib/site-chat/types";

/**
 * Conversation persistence for /chat.
 *
 * Phase 1: a local, per-browser store (`localStorage`). No server, no user id, no migration.
 * Phase 2: add a Supabase-backed store for signed-in users and a syncing facade that
 * implements this same `ConversationStore` interface. Callers should depend on the
 * interface, not on localStorage details.
 */
export const CONVERSATIONS_STORAGE_KEY = "receiver-site-chat-conversations";
export const CONVERSATIONS_VERSION = 1;
export const CONVERSATIONS_MAX = 50;
export const CONVERSATION_TITLE_MAX = 80;
export const CONVERSATIONS_CHANGE = "receiver-site-chat-conversations-change";

/** Dispatched in this tab when the user asks for a brand-new chat. */
export const NEW_CHAT_REQUEST = "receiver-site-chat-new";

export function requestNewChat() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NEW_CHAT_REQUEST));
}

/**
 * The draft id used when the URL has no `c` must never stay equal to a
 * conversation that is (or just was) in the address bar. Otherwise "שיחה חדשה"
 * (or deleting the open chat) navigates to `/chat` and reopens the same thread.
 */
export function nextDraftConversationId(
  urlId: string | null,
  draftId: string,
  previousUrlId: string | null,
  mint: () => string,
): { draftId: string; conversationId: string } {
  let nextDraft = draftId;
  if (urlId && nextDraft === urlId) nextDraft = mint();
  if (!urlId && previousUrlId && nextDraft === previousUrlId) nextDraft = mint();
  return { draftId: nextDraft, conversationId: urlId ?? nextDraft };
}

export function messagesEqual(left: readonly SiteChatMessage[], right: readonly SiteChatMessage[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export type ConversationMeta = {
  id: string;
  title: string;
  updatedAt: number;
};

export type StoredConversation = ConversationMeta & {
  messages: SiteChatMessage[];
};

export type ConversationStore = {
  list(): ConversationMeta[];
  get(id: string): StoredConversation | null;
  upsert(conversation: StoredConversation): void;
  remove(id: string): void;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const uuidSchema = z.string().uuid();

const evidenceRefSchema: z.ZodType<EvidenceRef> = z.object({
  ref: z.string().max(16),
  href: z.string().refine(isPropertyHref).nullable().optional(),
  chip: z.string().max(80),
  id: z.string().max(120),
  text: z.string().max(4000),
  source: z.string().max(200),
  kind: z.enum(["fact", "estimate", "interpretation", "missing"]),
  tool: z.enum(["get_property", "get_appraisal_facts", "get_domain_knowledge", "search_properties", "price_check"]),
});

const chatCardSchema: z.ZodType<ChatCard> = z.object({
  id: z.string().uuid(),
  url: z.string().max(200),
  title: z.string().max(200),
  address: z.string().max(200),
  city: z.string().max(80),
  typeLabel: z.string().max(40),
  rooms: z.number().nullable(),
  sizeSqm: z.number().nullable(),
  minPrice: z.number().nullable(),
  auctionAt: z.string().nullable(),
  deadline: z.enum(["open", "unset", "passed"]),
  imageUrl: z.string().max(500).nullable().optional(),
  imageIllustrative: z.boolean().optional(),
  daysToAuction: z.number().nullable().optional(),
});

const textPartSchema = z.object({ type: z.literal("text"), text: z.string().max(8000) });
const evidencePartSchema = z.object({ type: z.literal("data-evidence"), id: z.string().optional(), data: z.object({ refs: z.array(evidenceRefSchema).max(40) }) });
const cardsPartSchema = z.object({ type: z.literal("data-cards"), id: z.string().optional(), data: z.object({ items: z.array(chatCardSchema).max(10) }) });
const contextPartSchema = z.object({ type: z.literal("data-context"), id: z.string().optional(), data: z.object({ propertyIds: z.array(z.string().uuid()).max(10) }) });
const suggestionsPartSchema = z.object({ type: z.literal("data-suggestions"), id: z.string().optional(), data: z.object({ items: z.array(z.string().max(200)).max(8) }) });
const replacePartSchema = z.object({ type: z.literal("data-replace"), id: z.string().optional(), data: z.object({ text: z.string().max(4000) }) });

const partSchema = z.union([
  textPartSchema,
  evidencePartSchema,
  cardsPartSchema,
  contextPartSchema,
  suggestionsPartSchema,
  replacePartSchema,
]);

const messageSchema = z.object({
  id: z.string().min(1).max(80),
  role: z.enum(["user", "assistant"]),
  parts: z.array(partSchema).min(1).max(20),
});

const storedSchema = z.object({
  id: uuidSchema,
  title: z.string().min(1).max(CONVERSATION_TITLE_MAX + 1),
  updatedAt: z.number().int().positive(),
  messages: z.array(messageSchema).min(1).max(40),
});

const envelopeSchema = z.object({
  version: z.literal(CONVERSATIONS_VERSION),
  conversations: z.array(z.unknown()).max(CONVERSATIONS_MAX * 2),
});

export function isChatPath(pathname: string | null | undefined): boolean {
  return pathname === "/chat";
}

export function parseConversationId(value: string | null | undefined): string | null {
  const parsed = uuidSchema.safeParse(value?.trim());
  return parsed.success ? parsed.data : null;
}

export function chatPath(id?: string | null): string {
  const valid = parseConversationId(id ?? null);
  return valid ? `/chat?c=${valid}` : "/chat";
}

export function currentConversationId(search: string): string | null {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  return parseConversationId(new URLSearchParams(raw).get("c"));
}

/** Title shown in the history list: the first user question, trimmed and capped. */
export function conversationTitleFromText(text: string): string {
  const trimmed = text.replace(/\s+/gu, " ").trim();
  if (!trimmed) return "";
  if (trimmed.length <= CONVERSATION_TITLE_MAX) return trimmed;
  return `${trimmed.slice(0, CONVERSATION_TITLE_MAX - 1).trimEnd()}…`;
}

export function userMessageText(message: Pick<SiteChatMessage, "role" | "parts">): string {
  if (message.role !== "user") return "";
  return message.parts
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("")
    .trim();
}

export function titleFromMessages(messages: readonly SiteChatMessage[]): string {
  for (const message of messages) {
    const title = conversationTitleFromText(userMessageText(message));
    if (title) return title;
  }
  return "";
}

export function sanitizeMessages(messages: readonly SiteChatMessage[]): SiteChatMessage[] {
  const result: SiteChatMessage[] = [];
  for (const message of messages) {
    const parsed = messageSchema.safeParse(message);
    if (parsed.success) result.push(parsed.data as SiteChatMessage);
  }
  return result;
}

export function filterConversations(list: readonly ConversationMeta[], query: string): ConversationMeta[] {
  const needle = query.replace(/\s+/gu, " ").trim().toLocaleLowerCase("he");
  if (!needle) return [...list];
  return list.filter((item) => item.title.toLocaleLowerCase("he").includes(needle));
}

function toMeta(conversation: StoredConversation): ConversationMeta {
  return { id: conversation.id, title: conversation.title, updatedAt: conversation.updatedAt };
}

function parseAll(raw: string | null | undefined): StoredConversation[] {
  if (!raw) return [];
  try {
    const envelope = envelopeSchema.safeParse(JSON.parse(raw));
    if (!envelope.success) return [];
    const conversations: StoredConversation[] = [];
    for (const item of envelope.data.conversations) {
      const parsed = storedSchema.safeParse(item);
      if (!parsed.success) continue;
      const messages = sanitizeMessages(parsed.data.messages as SiteChatMessage[]);
      if (!messages.length) continue;
      conversations.push({ ...parsed.data, title: conversationTitleFromText(parsed.data.title) || parsed.data.title, messages });
    }
    conversations.sort((left, right) => right.updatedAt - left.updatedAt);
    return conversations;
  } catch {
    return [];
  }
}

function cap(conversations: StoredConversation[], keepId?: string): StoredConversation[] {
  if (conversations.length <= CONVERSATIONS_MAX) return conversations;
  const preferred = keepId ? conversations.find((item) => item.id === keepId) : undefined;
  const rest = conversations.filter((item) => item.id !== keepId);
  const room = preferred ? CONVERSATIONS_MAX - 1 : CONVERSATIONS_MAX;
  return preferred ? [preferred, ...rest.slice(0, room)] : rest.slice(0, CONVERSATIONS_MAX);
}

export function createConversationStore(
  storage: () => StorageLike | null,
  onChange: () => void = () => {},
): ConversationStore {
  let memory: StoredConversation[] = [];

  function read(): StoredConversation[] {
    try {
      const store = storage();
      if (store) return parseAll(store.getItem(CONVERSATIONS_STORAGE_KEY));
    } catch {
      // Private mode: fall back to the in-memory copy for this tab.
    }
    return memory;
  }

  function write(conversations: StoredConversation[]) {
    const next = conversations.slice().sort((left, right) => right.updatedAt - left.updatedAt);
    memory = next;
    try {
      storage()?.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify({ version: CONVERSATIONS_VERSION, conversations: next }));
    } catch {
      // Private mode or quota. The list still updates in this tab.
    }
    onChange();
  }

  return {
    list() {
      return read().map(toMeta);
    },
    get(id) {
      return read().find((item) => item.id === id) ?? null;
    },
    upsert(conversation) {
      const id = parseConversationId(conversation.id);
      const messages = sanitizeMessages(conversation.messages);
      const title = conversationTitleFromText(conversation.title) || titleFromMessages(messages);
      if (!id || !title || !messages.length) return;
      const current = read().filter((item) => item.id !== id);
      write(cap([{ id, title, updatedAt: conversation.updatedAt, messages }, ...current], id));
    },
    remove(id) {
      write(read().filter((item) => item.id !== id));
    },
  };
}

function notify() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CONVERSATIONS_CHANGE));
}

/** Phase-1 singleton: localStorage for every visitor. Swap this for a syncing store in phase 2. */
export const localConversationStore: ConversationStore = createConversationStore(
  () => (typeof window === "undefined" ? null : window.localStorage),
  notify,
);
