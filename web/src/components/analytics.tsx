"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { track } from "@vercel/analytics";
import { useEffect, useRef, type AnchorHTMLAttributes, type ReactNode } from "react";
import type { SiteEvent } from "@/lib/analytics";

/**
 * Analytics in the browser (docs/analytics.md).
 *
 * - Vercel Web Analytics counts page views and traffic sources, without cookies.
 *   It turns on once Analytics is enabled on the Vercel project; locally it only logs.
 * - Business events (a listing viewed, the firm's email or phone clicked, a
 *   document opened) go to our own /api/events, which stores them per listing.
 *   They are also sent to Vercel as custom events, which Vercel records only on
 *   plans that include them.
 */

/** Paths whose query string carries a one-time token. Vercel never sees it. */
const TOKEN_PATHS = ["/alerts/confirm", "/alerts/unsubscribe"];

function withoutTokens(event: BeforeSendEvent): BeforeSendEvent | null {
  try {
    const url = new URL(event.url);
    if (TOKEN_PATHS.includes(url.pathname)) {
      url.search = "";
      return { ...event, url: url.toString() };
    }
  } catch {
    return null;
  }
  return event;
}

export function SiteAnalytics() {
  return <Analytics beforeSend={withoutTokens} />;
}

/**
 * sendBeacon survives the navigation that a mailto:, tel:, or document link
 * starts, which a fetch would not. Failures are ignored: analytics must never
 * get in the way of the click.
 */
export function sendSiteEvent(event: SiteEvent, propertyId: string): void {
  try {
    const body = JSON.stringify({
      event,
      propertyId,
      path: window.location.pathname,
      referrer: document.referrer || null,
    });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/events", blob)) {
      void fetch("/api/events", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } });
    }
    track(event, { propertyId });
  } catch {
    // Ignore: an ad blocker or an old browser.
  }
}

/** Records one view of a listing page, once per mount. */
export function PropertyViewBeacon({ propertyId }: { propertyId: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    sendSiteEvent("property_view", propertyId);
  }, [propertyId]);
  return null;
}

type TrackedLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  event: SiteEvent;
  propertyId: string;
  children: ReactNode;
};

/** A plain link that records a click on it before the browser follows it. */
export function TrackedLink({ event, propertyId, onClick, children, ...rest }: TrackedLinkProps) {
  return (
    <a
      {...rest}
      onClick={(clickEvent) => {
        sendSiteEvent(event, propertyId);
        onClick?.(clickEvent);
      }}
    >
      {children}
    </a>
  );
}
