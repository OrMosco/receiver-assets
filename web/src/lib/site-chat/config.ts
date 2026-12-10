/**
 * Site-wide chat (/chat) switches. Server-side only. Production is always off,
 * whatever the env says, until Or approves a public launch.
 */
function notProduction() {
  return process.env.VERCEL_ENV !== "production";
}

export function siteChatEnabled() {
  return process.env.SITE_CHAT_ENABLED === "true" && notProduction();
}

/** Paid planner and writer calls. Off until Or approves the model cost. */
export function siteChatModelEnabled() {
  return siteChatEnabled() && process.env.SITE_CHAT_MODEL_ENABLED === "true" && Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Anonymous visitors may use the paid path only on a Vercel Preview (never when VERCEL_ENV is unset). */
export function siteChatAnonymousAllowed() {
  return process.env.SITE_CHAT_ALLOW_ANONYMOUS_PREVIEW === "true" && process.env.VERCEL_ENV === "preview";
}

function usd(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/** Spend caps in USD. Defaults follow docs/site-chat-plan.md: $3/day, $20/month. */
export function siteChatCaps() {
  return { dailyUsd: usd("SITE_CHAT_DAILY_CAP_USD", 3), monthlyUsd: usd("SITE_CHAT_MONTHLY_CAP_USD", 20) };
}
