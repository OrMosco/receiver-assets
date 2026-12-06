import test from "node:test";
import assert from "node:assert/strict";
import { deadlineLabel, safeImageUrl, visibleCards } from "@/lib/site-chat/cards";

const base = { url: "/properties/x", title: "t", address: "a", city: "חיפה", typeLabel: "דירה", rooms: null,
  sizeSqm: null, minPrice: null, auctionAt: null, deadline: "open" as const };

test("at most five cards are shown", () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ ...base, id: String(i) }));
  assert.equal(visibleCards(many).length, 5);
});

test("only the public property-images bucket over https survives", () => {
  const ok = "https://abc.supabase.co/storage/v1/object/public/property-images/p/1.jpg";
  assert.equal(safeImageUrl(ok), ok);
  assert.equal(safeImageUrl(ok + "?w=1"), null);
  assert.equal(safeImageUrl("https://abc.supabase.co/a.jpg"), null);
  assert.equal(safeImageUrl("http://abc.supabase.co/storage/v1/object/public/property-images/a.jpg"), null);
  assert.equal(safeImageUrl("javascript:alert(1)"), null);
  assert.equal(safeImageUrl(undefined), null);
});

test("deadline wording is preserved", () => {
  assert.equal(deadlineLabel({ ...base, id: "1", deadline: "unset" }), "טרם פורסם מועד");
});

test("cards include public cover and deadline fields only", async () => {
  const { listing, now } = await import("@/lib/site-chat/test-fixtures");
  const { toCard } = await import("@/lib/site-chat/inventory");
  const url = "https://abc.supabase.co/storage/v1/object/public/property-images/p/1.jpg";
  const card = toCard(listing({ city: "חיפה", image_url: url, image_is_illustrative: true, days_to_auction: 0 }), now);
  assert.equal(card.imageUrl, url);
  assert.equal(card.imageIllustrative, true);
  assert.equal(card.daysToAuction, 0);
  for (const key of ["lat", "lng", "receiver_id", "lawyer_phone"]) assert.ok(!(key in card));
});
