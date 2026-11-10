import "server-only";

import { connection } from "next/server";
import { isBotUserAgent, parseBrowserEvent } from "@/lib/analytics";
import { getRepository } from "@/lib/data";

const MAX_BODY_BYTES = 2048;

/**
 * Analytics beacon from the browser (docs/analytics.md). Always answers 204,
 * so the endpoint says nothing about which listings exist or what was stored.
 * Dropped without a write: crawlers and link previews, other sites' pages,
 * oversized or malformed bodies, unknown events. The database drops events
 * about a listing that is not public.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  const noContent = new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  const host = request.headers.get("host");

  if (isBotUserAgent(request.headers.get("user-agent"))) return noContent;
  const origin = request.headers.get("origin");
  if (origin && host && safeHost(origin) !== host.toLowerCase()) return noContent;

  const text = await request.text().catch(() => "");
  if (text.length === 0 || text.length > MAX_BODY_BYTES) return noContent;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return noContent;
  }
  const event = parseBrowserEvent(body, host);
  if (!event) return noContent;

  try {
    await getRepository().trackEvent(event);
  } catch (error) {
    console.error("[receiver-properties] event not stored", error instanceof Error ? error.message : error);
  }
  return noContent;
}

function safeHost(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}
