import test from "node:test";
import assert from "node:assert/strict";
import { dayKey, groupConversations, previousDayKey } from "@/lib/site-chat/history-groups";

const at = (iso: string) => Date.parse(iso);
const meta = (id: string, iso: string) => ({ id, title: id, updatedAt: at(iso) });

test("groups by Israel calendar day, newest first, empty groups omitted", () => {
  const now = at("2026-12-06T12:00:00+02:00");
  const groups = groupConversations([
    meta("old", "2026-11-01T10:00:00+02:00"),
    meta("today-early", "2026-12-06T00:30:00+02:00"),
    meta("yest", "2026-12-05T23:50:00+02:00"),
    meta("today-late", "2026-12-06T11:00:00+02:00"),
  ], now);
  assert.deepEqual(groups.map((g) => [g.key, g.items.map((i) => i.id)]), [
    ["today", ["today-late", "today-early"]], ["yesterday", ["yest"]], ["earlier", ["old"]],
  ]);
  assert.deepEqual(groups.map((g) => g.label), ["היום", "אתמול", "קודם"]);
});

test("midnight is decided in Israel time, not UTC", () => {
  // 23:30 UTC on Dec 5th is already Dec 6th 01:30 in Israel.
  assert.equal(dayKey(at("2026-12-05T23:30:00Z")), "2026-12-06");
});

test("yesterday survives daylight-saving changes", () => {
  assert.equal(previousDayKey("2026-10-26"), "2026-10-25"); // clocks went back on 25.10.2026
  assert.equal(previousDayKey("2026-03-28"), "2026-03-27"); // clocks went forward on 27.3.2026
  assert.equal(previousDayKey("2026-03-01"), "2026-02-28");
});

test("no groups for an empty list", () => {
  assert.deepEqual(groupConversations([], Date.now()), []);
});
