import { propertyAgentAnonymousPreviewAllowed } from "@/lib/property-agent/config";

export const modelDailyCap = 10;

// Internal preview only. This per-instance counter limits accidental repeated calls;
// the provider account's spending limit supplies the cross-instance ceiling.
const testers = new Map<string, {day: string; count: number}>();

export function propertyAgentClientKey(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = request.headers.get("x-real-ip")?.trim();
  return forwarded || real || "unknown";
}

export function consumeModelDailyCap(
  key: string,
  store: Map<string, {day: string; count: number}> = testers,
  now = new Date(),
): "allowed" | "limited" {
  const day = now.toISOString().slice(0, 10);
  const prior = store.get(key);
  const count = prior?.day === day ? prior.count : 0;
  if (count >= modelDailyCap) return "limited";
  store.set(key, {day, count: count + 1});
  return "allowed";
}

export type PropertyAgentAuthDeps = {
  anonymousAllowed?: boolean;
  testerIds?: string;
  getUser?: () => Promise<{user: {id: string} | null; error: {name?: string; status?: number} | null}>;
  store?: Map<string, {day: string; count: number}>;
  now?: Date;
};

export async function authorizePropertyAgentModel(request: Request, deps: PropertyAgentAuthDeps = {}) {
  const store = deps.store ?? testers;
  const now = deps.now ?? new Date();
  if (deps.anonymousAllowed ?? propertyAgentAnonymousPreviewAllowed()) {
    return consumeModelDailyCap("ip:" + propertyAgentClientKey(request), store, now);
  }
  const allow = (deps.testerIds ?? process.env.PROPERTY_AGENT_TESTER_IDS)?.split(",").map(id => id.trim());
  if (!allow?.length) return "forbidden";
  if (!deps.getUser) throw new Error("session_unavailable");
  const {user} = await deps.getUser();
  if (!user) return "guest";
  if (!allow.includes(user.id)) return "forbidden";
  return consumeModelDailyCap("user:" + user.id, store, now);
}
