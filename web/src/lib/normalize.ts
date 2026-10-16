/**
 * Mirrors `normalize_address` and the dedup date in `migrations/001` and `003`.
 * Lowercase, drop commas and periods, collapse whitespace. The auction date is
 * the calendar date in Asia/Jerusalem.
 */

export function normalizeAddress(raw: string | null | undefined): string | null {
  const folded = (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[.,]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return folded === "" ? null : folded;
}

export function jerusalemDate(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) {
    throw new Error(`Could not format auction date: ${iso}`);
  }
  return `${year}-${month}-${day}`;
}

export function dedupKey(address: string, auctionAt: string | null): string {
  const normalized = normalizeAddress(address);
  if (!normalized) {
    throw new Error("address is blank after normalization");
  }
  const date = auctionAt ? jerusalemDate(auctionAt) : "";
  return `${normalized}|${date}`;
}
