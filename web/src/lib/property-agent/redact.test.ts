import test from "node:test";
import assert from "node:assert/strict";
import { looksPrivate, redactPrivateParties } from "@/lib/property-agent/redact";

test("redaction keeps published lawyer contact and strips owner or debtor details", () => {
  const allowed = {emails: ["moshe@frei-law.co.il"], phones: ["073-7505404"]};
  const text = redactPrivateParties(
    "ליצירת קשר moshe@frei-law.co.il או 073-7505404. החייב: יוסי כהן, ת.ז. 123456789, טלפון 050-1112233, owner@private.test",
    allowed,
  );
  assert.match(text, /moshe@frei-law\.co\.il/);
  assert.match(text, /073-7505404/);
  assert.doesNotMatch(text, /050-1112233/);
  assert.doesNotMatch(text, /owner@private\.test/);
  assert.doesNotMatch(text, /123456789/);
  assert.doesNotMatch(text, /יוסי כהן/);
  assert.equal(looksPrivate("אימייל החייב: a@b.com"), true);
  assert.equal(looksPrivate("השטח הרשום"), false);
});
