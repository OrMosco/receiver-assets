/** `expires_at` is `scanned_at` plus 30 days, added in UTC. Matches the generated column. */
export function expiresAtFromScanned(scannedAt: string): string {
  const date = new Date(scannedAt);
  date.setUTCDate(date.getUTCDate() + 30);
  return date.toISOString();
}

/**
 * Whole days from `now` until `expires_at`.
 * `FLOOR(EXTRACT(EPOCH FROM (expires_at - now())) / 86400)`.
 * Negative after expiry.
 */
export function daysLeft(expiresAt: string, now: Date = new Date()): number {
  const millis = new Date(expiresAt).getTime() - now.getTime();
  return Math.floor(millis / 86_400_000);
}

/** Whole days until `auction_at`. Null when the auction has no date. Same floor as `days_left`. */
export function daysToAuction(auctionAt: string | null, now: Date = new Date()): number | null {
  if (!auctionAt) return null;
  const millis = new Date(auctionAt).getTime() - now.getTime();
  if (!Number.isFinite(millis)) return null;
  return Math.floor(millis / 86_400_000);
}
