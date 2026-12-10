import assert from "node:assert/strict";
import test from "node:test";
import {
  CONVERSATIONS_MAX,
  CONVERSATIONS_STORAGE_KEY,
  chatPath,
  conversationTitleFromText,
  createConversationStore,
  currentConversationId,
  filterConversations,
  isChatPath,
  messagesEqual,
  nextDraftConversationId,
  parseConversationId,
  titleFromMessages,
  type StoredConversation,
} from "@/lib/site-chat/conversations";
import type { SiteChatMessage } from "@/lib/site-chat/types";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => { data[key] = value; },
    removeItem: (key: string) => { delete data[key]; },
    data,
  };
}

const id1 = "11111111-1111-4111-8111-111111111111";
const id2 = "22222222-2222-4222-8222-222222222222";
const id3 = "33333333-3333-4333-8333-333333333333";

function userMessage(text: string, id = "m1"): SiteChatMessage {
  return { id, role: "user", parts: [{ type: "text", text }] };
}

function conversation(over: Partial<StoredConversation> & Pick<StoredConversation, "id" | "title">): StoredConversation {
  return {
    updatedAt: 1,
    messages: [userMessage(over.title, over.id)],
    ...over,
  };
}

test("titles come from the first user question, trimmed and capped", () => {
  assert.equal(conversationTitleFromText("  אילו דירות   בתל אביב?  "), "אילו דירות בתל אביב?");
  assert.equal(conversationTitleFromText("א".repeat(80)).length, 80);
  assert.equal(conversationTitleFromText("א".repeat(81)), `${"א".repeat(79)}…`);
  assert.equal(titleFromMessages([
    { id: "a", role: "assistant", parts: [{ type: "text", text: "שלום" }] },
    userMessage("  מה המחיר?  "),
  ]), "מה המחיר?");
  assert.equal(titleFromMessages([]), "");
});

test("conversation ids and /chat?c= urls", () => {
  assert.equal(parseConversationId(id1), id1);
  assert.equal(parseConversationId("nope"), null);
  assert.equal(parseConversationId(""), null);
  assert.equal(chatPath(id1), `/chat?c=${id1}`);
  assert.equal(chatPath("bad"), "/chat");
  assert.equal(chatPath(), "/chat");
  assert.equal(currentConversationId(`c=${id1}`), id1);
  assert.equal(currentConversationId(`?c=${id1}&x=1`), id1);
  assert.equal(currentConversationId("c=nope"), null);
  assert.equal(isChatPath("/chat"), true);
  assert.equal(isChatPath("/chat/"), false);
  assert.equal(isChatPath("/chats"), false);
});

test("store lists newest first, gets, updates, and deletes", () => {
  const storage = memoryStorage();
  const store = createConversationStore(() => storage);
  store.upsert(conversation({ id: id1, title: "ישנה", updatedAt: 10 }));
  store.upsert(conversation({ id: id2, title: "חדשה", updatedAt: 20 }));
  assert.deepEqual(store.list().map((item) => item.id), [id2, id1]);
  assert.equal(store.get(id1)?.title, "ישנה");
  store.upsert(conversation({ id: id1, title: "עודכנה", updatedAt: 30, messages: [userMessage("עודכנה"), { id: "a", role: "assistant", parts: [{ type: "text", text: "כן" }] }] }));
  assert.deepEqual(store.list().map((item) => [item.id, item.title]), [[id1, "עודכנה"], [id2, "חדשה"]]);
  assert.equal(store.get(id1)?.messages.length, 2);
  store.remove(id1);
  assert.deepEqual(store.list().map((item) => item.id), [id2]);
  assert.equal(store.get(id1), null);
});

test("store ignores empty or invalid upserts and skips corrupt rows", () => {
  const storage = memoryStorage({
    [CONVERSATIONS_STORAGE_KEY]: JSON.stringify({
      version: 1,
      conversations: [
        { id: id1, title: "תקינה", updatedAt: 5, messages: [{ id: "m", role: "user", parts: [{ type: "text", text: "תקינה" }] }] },
        { id: "not-a-uuid", title: "שבור", updatedAt: 9, messages: [] },
        { hello: true },
      ],
    }),
  });
  const store = createConversationStore(() => storage);
  assert.deepEqual(store.list().map((item) => item.id), [id1]);
  store.upsert(conversation({ id: "bad", title: "לא" }));
  store.upsert(conversation({ id: id2, title: "   ", messages: [{ id: "m", role: "assistant", parts: [{ type: "text", text: "שלום" }] }] }));
  assert.deepEqual(store.list().map((item) => item.id), [id1]);
});

test("store evicts the oldest conversations past the cap, but keeps the one being saved", () => {
  const storage = memoryStorage();
  const store = createConversationStore(() => storage);
  const ids: string[] = [];
  for (let i = 0; i < CONVERSATIONS_MAX; i += 1) {
    const id = `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;
    ids.push(id);
    store.upsert(conversation({ id, title: `שיחה ${i}`, updatedAt: i + 1 }));
  }
  const oldest = ids[0]!;
  const newest = ids.at(-1)!;
  const extra = "00000000-0000-4000-8000-000000000099";
  store.upsert(conversation({ id: extra, title: "חדשה", updatedAt: 10_000 }));
  const listed = store.list().map((item) => item.id);
  assert.equal(listed.length, CONVERSATIONS_MAX);
  assert.equal(listed[0], extra);
  assert.ok(!listed.includes(oldest));
  assert.ok(listed.includes(newest));
  store.upsert(conversation({ id: oldest, title: "חזרה", updatedAt: 20_000 }));
  const after = store.list().map((item) => item.id);
  assert.equal(after[0], oldest);
  assert.equal(after.length, CONVERSATIONS_MAX);
});

test("title search is case-insensitive and ignores extra spaces", () => {
  const list = [
    { id: id1, title: "דירות בתל אביב", updatedAt: 2 },
    { id: id2, title: "מגרש בחיפה", updatedAt: 1 },
  ];
  assert.deepEqual(filterConversations(list, "  תל  ").map((item) => item.id), [id1]);
  assert.deepEqual(filterConversations(list, "מגרש").map((item) => item.id), [id2]);
  assert.deepEqual(filterConversations(list, "ירושלים"), []);
  assert.equal(filterConversations(list, "  ").length, 2);
});

test("new chat does not reuse the conversation id that was in the URL", () => {
  // After a draft is attached to the URL, keep a spare id for the next new chat.
  assert.deepEqual(
    nextDraftConversationId(id1, id1, null, () => id2),
    { draftId: id2, conversationId: id1 },
  );
  // Navigating to bare /chat uses the spare, not the previous thread.
  assert.deepEqual(
    nextDraftConversationId(null, id2, id1, () => id3),
    { draftId: id2, conversationId: id2 },
  );
  // Bug case: the URL was cleared but the draft was never refreshed.
  assert.deepEqual(
    nextDraftConversationId(null, id1, id1, () => id2),
    { draftId: id2, conversationId: id2 },
  );
  // Opening an existing thread keeps it and leaves an unused spare alone.
  assert.deepEqual(
    nextDraftConversationId(id1, id2, null, () => id3),
    { draftId: id2, conversationId: id1 },
  );
  // A first visit to /chat (no previous id) keeps the current draft.
  assert.deepEqual(
    nextDraftConversationId(null, id1, null, () => id2),
    { draftId: id1, conversationId: id1 },
  );
});

test("messagesEqual compares stored chat snapshots", () => {
  const first = [userMessage("שלום")];
  const second = [userMessage("שלום")];
  const third = [userMessage("שלום"), { id: "a", role: "assistant" as const, parts: [{ type: "text" as const, text: "היי" }] }];
  assert.equal(messagesEqual(first, second), true);
  assert.equal(messagesEqual(first, third), false);
});

test("legacy and enriched result cards survive reloading a conversation", () => {
  const legacy = { id: id1, url: `/properties/${id1}`, title: "דירה", address: "הרצל", city: "חיפה",
    typeLabel: "דירה", rooms: null, sizeSqm: null, minPrice: null, auctionAt: null, deadline: "unset" as const };
  const enriched = { ...legacy, imageUrl: "https://abc.supabase.co/storage/v1/object/public/property-images/p.jpg",
    imageIllustrative: true, daysToAuction: 0 };
  const storage = memoryStorage();
  const parts = [{ type: "data-cards" as const, data: { items: [legacy, enriched] } }];
  createConversationStore(() => storage).upsert(conversation({ id: id1, title: "נכסים",
    messages: [userMessage("נכסים"), { id: "a", role: "assistant", parts }] }));
  assert.deepEqual(createConversationStore(() => storage).get(id1)?.messages[1].parts, parts);
});
