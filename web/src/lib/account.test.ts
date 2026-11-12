import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  favoritesDiff,
  mergeFavorites,
  parseAccountAlertsInput,
  parseProfileInput,
  safeNextPath,
} from "@/lib/account";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

describe("account helpers", () => {
  it("accepts an empty profile and a valid name and phone", () => {
    assert.deepEqual(parseProfileInput({ fullName: " ", phone: "" }), { ok: true, value: { fullName: null, phone: null } });
    assert.deepEqual(parseProfileInput({ fullName: " דנה ", phone: "052-123 4567" }), {
      ok: true,
      value: { fullName: "דנה", phone: "052-123 4567" },
    });
  });

  it("refuses a bad phone and a long name", () => {
    const parsed = parseProfileInput({ fullName: "x".repeat(201), phone: "call me" });
    assert.equal(parsed.ok, false);
    if (!parsed.ok) assert.deepEqual(Object.keys(parsed.fieldErrors).sort(), ["fullName", "phone"]);
    assert.equal(parseProfileInput({ fullName: "", phone: "123" }).ok, false);
  });

  it("reads account alerts with cities, frequency, and consent", () => {
    assert.deepEqual(parseAccountAlertsInput({ areaIds: [A, B, A], frequency: "weekly", consent: "yes" }), {
      ok: true,
      value: { areaIds: [A, B], frequency: "weekly", consentVersion: "alerts-v1" },
    });
    const bad = parseAccountAlertsInput({ areaIds: [], frequency: "hourly", consent: null });
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.deepEqual(Object.keys(bad.fieldErrors).sort(), ["areaIds", "consent", "frequency"]);
  });

  it("keeps the post-login path on this site", () => {
    assert.equal(safeNextPath(`/properties/${A}`), `/properties/${A}`);
    assert.equal(safeNextPath("/account"), "/account");
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example", "javascript:alert(1)", null, ""]) {
      assert.equal(safeNextPath(bad), "/account", String(bad));
    }
  });

  it("merges favorites from both sides on sign-in and drops non-ids", () => {
    assert.deepEqual(mergeFavorites([A, B, "junk"], [B, C]), { merged: [B, C, A], toServer: [A] });
  });

  it("mirrors a heart click as an add or a removal", () => {
    assert.deepEqual(favoritesDiff([A, B], [B, C]), { added: [C], removed: [A] });
  });
});
