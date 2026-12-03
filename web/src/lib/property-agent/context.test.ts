import test from "node:test";
import assert from "node:assert/strict";
import { parseAppraisalFacts } from "@/lib/appraisal";
import { fixtureAreas, fixtureProperties } from "@/lib/fixtures";
import { buildContext, contextBlock, estimateTokens, packContext } from "@/lib/property-agent/context";
import type { PropertyDetail } from "@/lib/data/repository";

const nir: PropertyDetail = {
  ...fixtureProperties[0],
  id: "9a64b132-7d79-4fe2-b029-5bb1b69ef625",
  status: "active",
  is_archived: false,
  days_left: 1,
  days_to_auction: -1,
  name: "should-not-appear",
  address: "should-not-appear-street",
  document_url: "https://example.com/private-doc",
  law_firm: "עו״ד משה פריי",
  lawyer_email: "moshe@frei-law.co.il",
  lawyer_phone: "073-7505404",
  receiver: {id: "r1", name: "משה פריי", law_firm: "עו״ד משה פריי"},
  area: fixtureAreas[0],
  size_sqm: null,
  rooms: 4,
  gush: 6712,
  helka: 254,
  sub_helka: 4,
  min_price: null,
  auction_at: "2026-11-02T21:59:00+00:00",
};

const appraisal = parseAppraisalFacts({
  property_id: nir.id,
  approved_at: "2026-12-02T19:45:00Z",
  field_sources: {registered_area_sqm: 2},
  registered_area_sqm: 98.4,
  gross_area_sqm: 105,
  rooms: 4,
  occupancy: "vacant",
  has_building_violations: false,
  has_mortgage: false,
  has_registry_notes: false,
  appraisal_date: "2026-10-06",
  extras: [
    {label: "גימור", value: "משופצת", page: 8},
    {label: "אימייל החייב", value: "owner@private.test", page: 3},
  ],
})!;

test("context includes published receiver contact and appraisal numbers, not owner or listing sentinels", () => {
  const packed = packContext(buildContext({property: nir, appraisal, now: Date.parse("2026-12-02T19:45:00Z")}));
  const body = contextBlock(packed.sections);
  assert.match(body, /moshe@frei-law\.co\.il/);
  assert.match(body, /073-7505404/);
  assert.match(body, /עו״ד משה פריי/);
  assert.match(body, /98\.4/);
  assert.match(body, /משופצת/);
  assert.doesNotMatch(body, /should-not-appear/);
  assert.doesNotMatch(body, /owner@private\.test/);
  assert.doesNotMatch(body, /https:\/\/example\.com\/private-doc/);
  assert.ok(packed.sections.some(section => section.id === "contact"));
  assert.ok(packed.tokens < 2500, `expected a compact context, got ${packed.tokens} tokens / ${packed.chars} chars`);
  // Rough cost for this listing with Haiku 5.5 input $0.10 / 1M and ~400 output tokens at $0.50 / 1M.
  const promptOverhead = 800;
  const inputTokens = packed.tokens + promptOverhead;
  const usd = (inputTokens * 0.1 + 400 * 0.5) / 1_000_000;
  assert.ok(usd < 0.002, `expected well under a cent, got ${usd}`);
  console.info("[property-agent] nir context estimate", {chars: packed.chars, tokens: packed.tokens, inputTokens, estimatedUsd: Number(usd.toFixed(6))});
});

test("context budget clips later excerpts and estimateTokens is conservative", () => {
  const excerpt = {id: "doc-1", docType: "appraisal", text: "א".repeat(20_000)};
  const packed = packContext(buildContext({property: nir, appraisal, excerpts: [excerpt]}), 1_000);
  assert.ok(packed.chars <= 1_000);
  assert.ok(estimateTokens("שלום") >= 2);
});
