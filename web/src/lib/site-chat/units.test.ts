import test from "node:test";
import assert from "node:assert/strict";
import { siteChatEnabled, siteChatModelEnabled, siteChatAnonymousAllowed } from "@/lib/site-chat/config";
import { anonymousDailyLimit, budgetOpen, consumeQuota, recordSpend, signedInDailyLimit } from "@/lib/site-chat/quota";
import { matchCities, routeByRules } from "@/lib/site-chat/rules";
import { validateSiteText } from "@/lib/site-chat/replies";
import { similarListings } from "@/lib/site-chat/price";
import { listing } from "@/lib/site-chat/test-fixtures";

function withEnv(env: Record<string, string | undefined>, run: () => void) {
  const saved = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  for (const [key, value] of Object.entries(env)) if (value === undefined) delete process.env[key];
  try { run(); } finally {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
}

test("production is hard-off regardless of flags", () => {
  withEnv({ SITE_CHAT_ENABLED: "true", SITE_CHAT_MODEL_ENABLED: "true", ANTHROPIC_API_KEY: "x", SITE_CHAT_ALLOW_ANONYMOUS_PREVIEW: "true", VERCEL_ENV: "production" }, () => {
    assert.equal(siteChatEnabled(), false);
    assert.equal(siteChatModelEnabled(), false);
    assert.equal(siteChatAnonymousAllowed(), false);
  });
  withEnv({ SITE_CHAT_ENABLED: "true", SITE_CHAT_MODEL_ENABLED: "false", VERCEL_ENV: "preview", SITE_CHAT_ALLOW_ANONYMOUS_PREVIEW: "true" }, () => {
    assert.equal(siteChatEnabled(), true);
    assert.equal(siteChatModelEnabled(), false);
    assert.equal(siteChatAnonymousAllowed(), true);
  });
  withEnv({ SITE_CHAT_ALLOW_ANONYMOUS_PREVIEW: "true", VERCEL_ENV: undefined }, () => assert.equal(siteChatAnonymousAllowed(), false));
});

test("daily quotas: 5 anonymous, 30 signed in", () => {
  const store = new Map();
  const at = new Date("2026-12-03T10:00:00Z");
  for (let i = 0; i < anonymousDailyLimit; i += 1) assert.equal(consumeQuota("anon:a", anonymousDailyLimit, at, store), "allowed");
  assert.equal(consumeQuota("anon:a", anonymousDailyLimit, at, store), "limited");
  assert.equal(consumeQuota("anon:a", anonymousDailyLimit, new Date("2026-12-04T10:00:00Z"), store), "allowed");
  assert.equal(signedInDailyLimit, 30);
});

test("spend caps close the paid path", () => {
  const state = { day: "", month: "", dayUsd: 0, monthUsd: 0 };
  const at = new Date("2026-12-03T10:00:00Z");
  assert.equal(budgetOpen({ dailyUsd: 3, monthlyUsd: 20 }, at, state), true);
  recordSpend(3.01, at, state);
  assert.equal(budgetOpen({ dailyUsd: 3, monthlyUsd: 20 }, at, state), false);
  assert.equal(budgetOpen({ dailyUsd: 3, monthlyUsd: 20 }, new Date("2026-12-04T10:00:00Z"), state), true);
});

test("city matching handles short forms and prefixes", () => {
  const cities = ["תל אביב-יפו", "חיפה", "פתח תקווה"];
  assert.deepEqual(matchCities("דירות בת״א", cities), ["תל אביב-יפו"]);
  assert.deepEqual(matchCities("מה יש בחיפה?", cities), ["חיפה"]);
  assert.deepEqual(matchCities("נכסים בפתח תקוה", cities), ["פתח תקווה"]);
});

test("rules: price with filters searches then checks price; plain question without listing words needs the planner", () => {
  const action = routeByRules("האם המחיר של הדירות הזולות טוב?", [], ["חיפה"]);
  assert.equal(action?.kind, "search");
  assert.equal(action?.kind === "search" && action.price, true);
  assert.equal(action?.kind === "search" && action.filters.sort, "price_asc");
  assert.equal(routeByRules("ספר לי בדיחה", [], []), null);
  const rooms = routeByRules("דירות 4 חדרים עד 2 מיליון", [], []);
  assert.equal(rooms?.kind === "search" && rooms.filters.minPriceMax, 2_000_000);
  assert.equal(rooms?.kind === "search" && rooms.filters.roomsMin, 4);
});

test("writer validation: numbers must come from tool results; markers in range", () => {
  const facts = [{ id: "a", text: "מחיר מינימום 900,000 ₪.", source: "מודעות הכינוס באתר", tool: "search_properties" as const, kind: "fact" as const }];
  assert.equal(validateSiteText("המחיר 900,000 ₪ [E1].", facts), true);
  assert.equal(validateSiteText("המחיר 950,000 ₪ [E1].", facts), false);
  assert.equal(validateSiteText("ראו [E2].", facts), false);
  assert.equal(validateSiteText("שלום! איך אפשר לעזור?", []), true);
});

test("per-sqm comparison needs at least 5 similar listings", () => {
  const target = listing({ city: "חיפה", min_price: 800_000, size_sqm: 80 });
  const peers = Array.from({ length: 5 }, (_, i) => listing({ city: "חיפה", min_price: 1_000_000 + i * 10_000, size_sqm: 80 }));
  assert.equal(similarListings(target, [target, ...peers.slice(0, 4)]).medianPerSqm, null);
  assert.equal(similarListings(target, [target, ...peers]).medianPerSqm, 12750);
});
