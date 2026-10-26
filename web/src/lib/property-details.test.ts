import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatShekel, formatSqm } from "./format.ts";
import { detailsForMode } from "./mock-ben-yehuda.ts";
import {
  DETAIL_PREVIEW_COUNT,
  formatPropertyDetailValue,
  visiblePropertyDetails,
} from "./property-details.ts";

describe("formatPropertyDetailValue", () => {
  it("formats money with shekels", () => {
    assert.equal(formatPropertyDetailValue(50000, "money"), formatShekel(50000));
    assert.match(formatPropertyDetailValue(50000, "money"), /₪/);
    assert.match(formatPropertyDetailValue(50000, "money"), /50,000/);
  });

  it("formats a numeric string amount", () => {
    assert.equal(formatPropertyDetailValue("50,000", "money"), formatShekel(50000));
  });

  it("formats an area number with square meters", () => {
    assert.equal(formatPropertyDetailValue(1341, "area"), formatSqm(1341));
    assert.equal(formatPropertyDetailValue(1341, "area"), "1,341 מ״ר");
    assert.equal(formatPropertyDetailValue("221", "area"), "221 מ״ר");
  });

  it("keeps a lawyer's area phrase", () => {
    assert.equal(formatPropertyDetailValue("כ-1,341 מ״ר ברוטו", "area"), "כ-1,341 מ״ר ברוטו");
    assert.equal(formatPropertyDetailValue("2 מרתפים, 221 מ״ר", "area"), "2 מרתפים, 221 מ״ר");
  });

  it("keeps text as written", () => {
    assert.equal(formatPropertyDetailValue("אין", "text"), "אין");
    assert.equal(formatPropertyDetailValue("קו שלישי לים", "text"), "קו שלישי לים");
    assert.equal(formatPropertyDetailValue("7081", "text"), "7081");
  });

  it("formats a plain number with grouping", () => {
    assert.equal(formatPropertyDetailValue(14, "number"), "14");
    assert.equal(formatPropertyDetailValue(1341, "number"), "1,341");
  });

  it("falls back when money is not numeric", () => {
    assert.equal(formatPropertyDetailValue("לא פורסם", "money"), "לא פורסם");
  });

  it("formats the Ben Yehuda monthly income in shekels", () => {
    const income = detailsForMode("default").find((item) => item.label === "הכנסה חודשית");
    assert.ok(income);
    const formatted = formatPropertyDetailValue(income.value, income.type);
    assert.match(formatted, /₪/);
    assert.match(formatted, /50,000/);
  });
});

describe("visiblePropertyDetails", () => {
  it("shows 3 and 10 items in full, and collapses 25 until expanded", () => {
    const short = detailsForMode("3");
    const mock = detailsForMode("default");
    const long = detailsForMode("25");
    assert.equal(short.length, 3);
    assert.equal(mock.length, 10);
    assert.equal(long.length, 25);
    assert.equal(visiblePropertyDetails(short, false).length, 3);
    assert.equal(visiblePropertyDetails(mock, false).length, 10);
    assert.equal(visiblePropertyDetails(long, false).length, DETAIL_PREVIEW_COUNT);
    assert.equal(visiblePropertyDetails(long, true).length, 25);
  });

  it("keeps labels unique at every preview length", () => {
    for (const mode of ["default", "3", "25"] as const) {
      const labels = detailsForMode(mode).map((item) => item.label);
      assert.equal(new Set(labels).size, labels.length);
    }
  });
});
