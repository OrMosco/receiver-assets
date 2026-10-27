import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PropertyListItem } from "./data/repository.ts";
import { heroContent } from "./hero.ts";

function listing(id: string, days: number | null): PropertyListItem {
  const auctionAt = days === null ? null : new Date(Date.UTC(2026, 10, 1) + days * 86_400_000).toISOString();
  return {
    id,
    city: "חיפה",
    address: `רחוב ${id}`,
    name: null,
    property_type: "apartment",
    min_price: null,
    auction_at: auctionAt,
    days_to_auction: days,
    image_url: null,
    image_is_illustrative: false,
    gush: null,
  } as PropertyListItem;
}

describe("heroContent", () => {
  it("spotlights the nearest deadline and lists the next three", () => {
    const result = heroContent([
      listing("far", 40),
      listing("soon", 2),
      listing("b", 10),
      listing("c", 12),
      listing("d", 20),
      listing("e", 30),
    ]);
    assert.equal(result.spotlight?.id, "soon");
    assert.deepEqual(result.upcoming.map((item) => item.id), ["b", "c", "d"]);
  });

  it("skips passed and undated listings", () => {
    const result = heroContent([listing("passed", -1), listing("undated", null), listing("today", 0)]);
    assert.equal(result.spotlight?.id, "today");
    assert.deepEqual(result.upcoming, []);
  });

  it("returns nothing when no listing has a coming deadline", () => {
    assert.deepEqual(heroContent([listing("undated", null)]), { spotlight: null, upcoming: [] });
  });

  it("passes only the fields the slide needs", () => {
    const spotlight = heroContent([{ ...listing("a", 3), law_firm: "משרד", lawyer_email: "x@y.co" } as PropertyListItem]).spotlight;
    assert.ok(spotlight);
    assert.equal("law_firm" in spotlight, false);
    assert.equal("lawyer_email" in spotlight, false);
  });
});
