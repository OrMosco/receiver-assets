import type { ChatCard } from "@/lib/site-chat/inventory";
import { formatShortDateTime } from "@/lib/format";

export const maxVisibleCards = 5;

export function visibleCards(cards: readonly ChatCard[]): ChatCard[] {
  return cards.slice(0, maxVisibleCards);
}

const imagePath = "/storage/v1/object/public/property-images/";

/** Mirrors images.remotePatterns in next.config.ts: only the public property-images bucket, https, no query. */
export function safeImageUrl(url: string | null | undefined): string | null {
  if (!url || url.length > 500) return null;
  try {
    const parsed = new URL(url);
    const ok = parsed.protocol === "https:" && /^[a-z0-9-]+\.supabase\.co$/i.test(parsed.hostname)
      && !parsed.port && !parsed.username && !parsed.password && !parsed.hash
      && parsed.pathname.startsWith(imagePath) && parsed.search === "";
    return ok ? parsed.href : null;
  } catch {
    return null;
  }
}

export function deadlineLabel(card: ChatCard): string {
  if (card.deadline === "unset" || !card.auctionAt) return "טרם פורסם מועד";
  const when = formatShortDateTime(card.auctionAt);
  return card.deadline === "passed" ? `המועד עבר (${when})` : `הגשה עד ${when}`;
}
