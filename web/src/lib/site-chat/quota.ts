import { createHmac } from "node:crypto";

/** Daily question limits from Or's decision (03/12/2026). Only paid (model) turns count. */
export const anonymousDailyLimit = 5;
export const signedInDailyLimit = 30;

type Counter = { day: string; count: number };
type Spend = { day: string; month: string; dayUsd: number; monthUsd: number };

// Preview MVP: per-instance memory. Not a shared ceiling across serverless instances;
// the provider-side spend limit is the hard backstop until migration 029 (chat_turns + agent_gate) lands.
const counters = new Map<string, Counter>();
const spend: Spend = { day: "", month: "", dayUsd: 0, monthUsd: 0 };

export function clientKey(request: Request, now = new Date()) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || "unknown";
  const agent = (request.headers.get("user-agent") ?? "").split("/")[0]!.slice(0, 40);
  const secret = (process.env.SITE_CHAT_QUOTA_SECRET ?? "site-chat-preview") + now.toISOString().slice(0, 10);
  // Hash so the IP never sits in memory or logs in clear text.
  return "anon:" + createHmac("sha256", secret).update(ip + "|" + agent).digest("hex").slice(0, 32);
}

export function consumeQuota(key: string, limit: number, now = new Date(), store = counters): "allowed" | "limited" {
  const day = now.toISOString().slice(0, 10);
  const prior = store.get(key);
  const count = prior?.day === day ? prior.count : 0;
  if (count >= limit) return "limited";
  store.set(key, { day, count: count + 1 });
  return "allowed";
}

function roll(now: Date, state: Spend) {
  const day = now.toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  if (state.month !== month) { state.month = month; state.monthUsd = 0; }
  if (state.day !== day) { state.day = day; state.dayUsd = 0; }
}

export function budgetOpen(caps: { dailyUsd: number; monthlyUsd: number }, now = new Date(), state = spend) {
  roll(now, state);
  return state.dayUsd < caps.dailyUsd && state.monthUsd < caps.monthlyUsd;
}

export function recordSpend(usd: number | null, now = new Date(), state = spend) {
  if (usd === null || !Number.isFinite(usd) || usd <= 0) return;
  roll(now, state);
  state.dayUsd += usd;
  state.monthUsd += usd;
}
