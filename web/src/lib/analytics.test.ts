import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanPath, isBotUserAgent, parseBrowserEvent, referrerHost } from "@/lib/analytics";

const ID = "11111111-1111-4111-8111-111111111111";
const HOST = "receiver-assets.vercel.app";

describe("analytics events", () => {
  it("accepts a listing event from the browser and keeps only safe fields", () => {
    assert.deepEqual(
      parseBrowserEvent(
        {
          event: "contact_email_click",
          propertyId: ID.toUpperCase(),
          path: `/properties/${ID}?utm_source=x&email=a@b.co`,
          referrer: "https://www.google.com/search?q=private",
          extra: "ignored",
        },
        HOST,
      ),
      { event: "contact_email_click", propertyId: ID, path: `/properties/${ID}`, referrerHost: "google.com" },
    );
  });

  it("refuses unknown events, server-only events, and a missing or extra property id", () => {
    assert.equal(parseBrowserEvent({ event: "made_up", propertyId: ID }, HOST), null);
    assert.equal(parseBrowserEvent({ event: "alert_signup" }, HOST), null);
    assert.equal(parseBrowserEvent({ event: "property_view" }, HOST), null);
    assert.equal(parseBrowserEvent({ event: "property_view", propertyId: "not-a-uuid" }, HOST), null);
    assert.equal(parseBrowserEvent(null, HOST), null);
    assert.equal(parseBrowserEvent([], HOST), null);
  });

  it("keeps an external referrer host and drops our own, bad URLs, and empty values", () => {
    assert.equal(referrerHost("https://m.facebook.com/story?id=1", HOST), "m.facebook.com");
    assert.equal(referrerHost(`https://${HOST}/map`, HOST), null);
    assert.equal(referrerHost("http://localhost:3000/", "localhost:3000"), null);
    assert.equal(referrerHost("not a url", HOST), null);
    assert.equal(referrerHost("", HOST), null);
  });

  it("keeps the path without a query and refuses anything that is not a path", () => {
    assert.equal(cleanPath("/alerts/confirm?token=abc"), "/alerts/confirm");
    assert.equal(cleanPath("https://evil.example/"), null);
    assert.equal(cleanPath(`/${"a".repeat(400)}`)?.length, 300);
  });

  it("treats crawlers, link previews, scripts, and a missing user agent as bots", () => {
    assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)"), true);
    assert.equal(isBotUserAgent("WhatsApp/2.23"), true);
    assert.equal(isBotUserAgent("curl/8.0"), true);
    assert.equal(isBotUserAgent(null), true);
    assert.equal(
      isBotUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1"),
      false,
    );
  });
});
