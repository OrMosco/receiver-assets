import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatShekel, formatSqm } from "./format.ts";
import {
  DETAIL_PREVIEW_COUNT,
  formatPropertyDetailValue,
  visiblePropertyDetails,
  type PropertyDetailItem,
} from "./property-details.ts";

function detailRows(count: number): PropertyDetailItem[] {
  return Array.from({ length: count }, (_, index) => ({
    label: `שורה ${index + 1}`,
    value: index + 1,
    type: "number" as const,
  }));
}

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

  it("formats an ISO date and keeps an unparseable date as written", () => {
    const formatted = formatPropertyDetailValue("2026-10-26", "date");
    assert.match(formatted, /26/);
    assert.match(formatted, /2026/);
    assert.notEqual(formatted, "2026-10-26");
    assert.equal(formatPropertyDetailValue("לא ידוע", "date"), "לא ידוע");
  });
});

describe("visiblePropertyDetails", () => {
  it("shows 3 and 10 items in full, and collapses 25 until expanded", () => {
    const short = detailRows(3);
    const mock = detailRows(10);
    const long = detailRows(25);
    assert.equal(visiblePropertyDetails(short, false).length, 3);
    assert.equal(visiblePropertyDetails(mock, false).length, 10);
    assert.equal(visiblePropertyDetails(long, false).length, DETAIL_PREVIEW_COUNT);
    assert.equal(visiblePropertyDetails(long, true).length, 25);
  });

  it("keeps labels unique at every preview length", () => {
    for (const count of [3, 10, 25]) {
      const labels = detailRows(count).map((item) => item.label);
      assert.equal(new Set(labels).size, labels.length);
    }
  });
});
