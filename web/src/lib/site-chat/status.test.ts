import test from "node:test";
import assert from "node:assert/strict";
import { defaultStatusLabel, statusLabel, thinkingDurationLabel } from "@/lib/site-chat/status";

test("labels are Hebrew and never empty", () => {
  for (const key of ["planning", "searching", "reading_property", "checking_price", "writing"] as const) {
    assert.match(statusLabel({ key }), /[\u0590-\u05FF]/);
  }
  assert.equal(statusLabel(null), defaultStatusLabel);
});

test("a single searched city is named", () => {
  assert.equal(statusLabel({ key: "searching", detail: "חיפה" }), "מחפש נכסים בחיפה…");
  assert.equal(statusLabel({ key: "searching" }), "מחפש נכסים…");
});

test("thinking time uses the singular for one second", () => {
  assert.equal(thinkingDurationLabel(1), "חשיבה במשך שנייה אחת");
  assert.equal(thinkingDurationLabel(8), "חשיבה במשך 8 שניות");
});
