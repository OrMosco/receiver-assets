import test from "node:test";
import assert from "node:assert/strict";
import { RESUME_WINDOW_MS, chatEntryHref, lastConversation } from "@/lib/site-chat/resume";

const now = Date.parse("2026-12-06T12:00:00+02:00");
const id1 = "6f1c0a9e-1111-4111-8111-111111111111";
const id2 = "6f1c0a9e-2222-4222-8222-222222222222";
const m = (id: string, ageMs: number) => ({ id, title: id, updatedAt: now - ageMs });

test("no conversations: a blank chat", () => {
  assert.equal(chatEntryHref([], now), "/chat");
});

test("the most recently updated conversation is resumed regardless of array order", () => {
  const list = [m(id1, 5 * 3600_000), m(id2, 3600_000)];
  assert.equal(lastConversation(list, now)?.id, id2);
  assert.equal(chatEntryHref(list, now), `/chat?c=${id2}`);
});

test("a stale conversation is not resumed", () => {
  assert.equal(chatEntryHref([m(id1, RESUME_WINDOW_MS + 1)], now), "/chat");
});

test("exactly seven days is within the window; deletion falls back to the next latest", () => {
  const recent = m(id1, 0);
  const boundary = m(id2, RESUME_WINDOW_MS);
  assert.equal(chatEntryHref([boundary, recent], now), `/chat?c=${id1}`);
  assert.equal(chatEntryHref([boundary], now), `/chat?c=${id2}`);
  assert.equal(chatEntryHref([boundary], now + 1), "/chat");
});
