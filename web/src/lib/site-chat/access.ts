import { siteChatAnonymousAllowed, siteChatCaps } from "@/lib/site-chat/config";
import { anonymousDailyLimit, budgetOpen, clientKey, consumeQuota, signedInDailyLimit } from "@/lib/site-chat/quota";
import type { Access } from "@/lib/site-chat/handler";

type SessionUser = () => Promise<{ user: { id: string } | null }>;

/** Paid turns only: spend caps first, then 30/day for a signed-in user or 5/day for an anonymous visitor. */
export async function authorizeSiteChat(request: Request, getUser: SessionUser, deps: {
  anonymousAllowed?: boolean; caps?: { dailyUsd: number; monthlyUsd: number }; now?: Date;
} = {}): Promise<Access> {
  const now = deps.now ?? new Date();
  if (!budgetOpen(deps.caps ?? siteChatCaps(), now)) return "budget";
  const { user } = await getUser();
  if (user) return consumeQuota("user:" + user.id, signedInDailyLimit, now);
  if (!(deps.anonymousAllowed ?? siteChatAnonymousAllowed())) return "guest";
  return consumeQuota(clientKey(request, now), anonymousDailyLimit, now);
}
