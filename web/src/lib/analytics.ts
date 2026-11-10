/**
 * First-party analytics events (migration 021, docs/analytics.md).
 *
 * Page views and traffic sources come from Vercel Web Analytics. These events
 * are the ones a law firm will ask about in Phase 4: views of its listing and
 * clicks on its email or phone. Nothing personal is sent or stored: no IP
 * address, no user agent, no cookie or visitor id.
 *
 * Shared by the browser beacon and the /api/events route, so it has no server
 * or browser imports.
 */

export const siteEvents = [
  "property_view",
  "contact_email_click",
  "contact_phone_click",
  "document_open",
  "alert_signup",
  "alert_confirmed",
  "alert_unsubscribed",
] as const;

export type SiteEvent = (typeof siteEvents)[number];

/** Events about one listing. The others must not carry a property id. */
export const propertyEvents = [
  "property_view",
  "contact_email_click",
  "contact_phone_click",
  "document_open",
] as const satisfies readonly SiteEvent[];

/** Events the browser may send to /api/events. Signup events are recorded on the server. */
export const browserEvents = propertyEvents;

export type SiteEventInput = {
  event: SiteEvent;
  propertyId: string | null;
  path: string | null;
  referrerHost: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOST = /^[a-z0-9.-]{1,255}$/;

export function isSiteEvent(value: unknown): value is SiteEvent {
  return typeof value === "string" && (siteEvents as readonly string[]).includes(value);
}

export function isPropertyEvent(event: SiteEvent): boolean {
  return (propertyEvents as readonly string[]).includes(event);
}

/**
 * The host of an external referrer, or null. The full URL is never kept: a
 * search query or a path can carry personal data. Our own host is dropped.
 */
export function referrerHost(referrer: unknown, ownHost: string | null): string | null {
  if (typeof referrer !== "string" || referrer.length === 0) return null;
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  const own = ownHost?.toLowerCase().replace(/^www\./, "").replace(/:\d+$/, "") ?? null;
  if (!HOST.test(host) || host === own) return null;
  return host;
}

/** Only the path, without the query string, capped at the database limit. */
export function cleanPath(path: unknown): string | null {
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  const withoutQuery = path.split(/[?#]/, 1)[0] ?? "";
  return withoutQuery.slice(0, 300) || null;
}

/**
 * Body of POST /api/events from the browser. Returns null for anything that is
 * not a known browser event with the fields it needs.
 */
export function parseBrowserEvent(body: unknown, ownHost: string | null): SiteEventInput | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const raw = body as Record<string, unknown>;
  if (!isSiteEvent(raw.event) || !(browserEvents as readonly string[]).includes(raw.event)) return null;
  const propertyId = typeof raw.propertyId === "string" && UUID.test(raw.propertyId) ? raw.propertyId.toLowerCase() : null;
  if (isPropertyEvent(raw.event) !== (propertyId !== null)) return null;
  return {
    event: raw.event,
    propertyId,
    path: cleanPath(raw.path),
    referrerHost: referrerHost(raw.referrer, ownHost),
  };
}

const BOT_USER_AGENT =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|curl|wget|python-requests|headless|lighthouse/i;

/** Crawlers, link previews, and scripts. Their events are dropped. */
export function isBotUserAgent(userAgent: string | null): boolean {
  if (!userAgent) return true;
  return BOT_USER_AGENT.test(userAgent);
}
