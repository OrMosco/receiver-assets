import test from "node:test";
import assert from "node:assert/strict";
import { contextIds, isPropertyScopedTurn, subjectOf } from "@/lib/site-chat/subject";

const card = (id: string) => ({ id, url: `/properties/${id}`, title: id, address: "a", city: "חיפה", typeLabel: "דירה", rooms: null, sizeSqm: null, minPrice: null, auctionAt: null, deadline: "open" as const });

test("a fresh chat opened about a listing uses the focus", () => {
  assert.equal(subjectOf(null, card("a"))?.id, "a");
  assert.deepEqual(contextIds(card("a"), false, []), ["a"]);
});

test("one listing in the last answer becomes the subject; several do not", () => {
  assert.equal(subjectOf({ ids: ["b"], cards: [card("b")] }, card("a"))?.id, "b");
  assert.equal(subjectOf({ ids: ["b", "c"], cards: [card("b"), card("c")] }, card("a")), null);
});

test("dismissing sends no context; otherwise the last answer ids are kept", () => {
  assert.deepEqual(contextIds(card("a"), true, ["x"]), []);
  assert.deepEqual(contextIds(null, false, ["x", "y"]), ["x", "y"]);
});

test("a new search leaves scoped mode; follow-ups and unknown questions stay", () => {
  assert.equal(isPropertyScopedTurn(["a"], { kind: "search", filters: { deadline: "open", sort: "deadline_soonest", limit: 5 }, price: false }), false);
  assert.equal(isPropertyScopedTurn(["a"], { kind: "price_previous", ids: ["a"] }), true);
  assert.equal(isPropertyScopedTurn(["a"], { kind: "details_previous", ids: ["a"], focus: "all" }), true);
  assert.equal(isPropertyScopedTurn(["a"], null), true);
  assert.equal(isPropertyScopedTurn(["a", "b"], null), false);
  assert.equal(isPropertyScopedTurn([], null), false);
});

test("a request for more detail is distinct from a request for a lawyer", async () => {
  const { routeByRules } = await import("@/lib/site-chat/rules");
  assert.deepEqual(routeByRules("ספר לי עוד על הנכס הזה", ["a"], []), { kind: "details_previous", ids: ["a"], focus: "all" });
  assert.deepEqual(routeByRules("מה הטלפון של עו״ד של הנכס הזה?", ["a"], []), { kind: "details_previous", ids: ["a"], focus: "contact" });
});
