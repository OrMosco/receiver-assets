import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mockPropertyData } from "./mock-ben-yehuda.ts";
import type { PropertyDetailItem } from "./property-details.ts";
import { filledPropertyDetails } from "./property-details.ts";
import { presentText, visiblePropertySections } from "./property-sections.ts";

const emptyRow = (value: PropertyDetailItem["value"], label = "ריק"): PropertyDetailItem => ({
  label,
  value,
  type: "text",
});

describe("visiblePropertySections", () => {
  it("drops empty detail values and hides sections that have no content", () => {
    const visible = visiblePropertySections({
      saleKind: null,
      details: [
        emptyRow(null, "שטח רשום"),
        emptyRow(undefined, "הערה"),
        emptyRow("   ", "רווח"),
        emptyRow("", "מחרוזת ריקה"),
        emptyRow(Number.NaN, "לא מספר"),
        { label: "  ", value: "יש ערך בלי כותרת", type: "text" },
        { label: "קומות", value: 0, type: "number" },
      ],
      lawyerNote: "  ",
      summary: [{ fact: "  ", source: "שמאות, עמ׳ 4" }],
      documents: [
        {
          title: "  ",
          typeLabel: "PDF",
          extension: "pdf",
          date: "2026-09-12",
          dateLabel: "12.09.2026",
          href: "/mock/files/apartment-areas.pdf",
          fileName: "apartment-areas.pdf",
        },
      ],
      lastUpdated: { date: "  ", label: "26.10.2026" },
      updates: [{ date: "2026-10-26", label: "26.10", text: "   " }],
    });

    assert.equal(visible.showSale, false);
    assert.equal(visible.showLawyerNote, false);
    assert.equal(visible.showSummary, false);
    assert.equal(visible.showDocuments, false);
    assert.equal(visible.showUpdates, false);
    assert.equal(visible.showDetails, true);
    assert.deepEqual(
      visible.details.map((item) => item.label),
      ["קומות"],
    );
    assert.equal(visible.details[0]?.value, 0);
  });

  it("keeps a section when only part of its data is present", () => {
    const noteOnly = visiblePropertySections({
      saleKind: "regular",
      details: [],
      lawyerNote: "ניתן לתאם ביקור.",
      summary: [
        { fact: "הייעוד מסחרי.", source: "תב״ע, עמ׳ 2" },
        { fact: "", source: "שמאות, עמ׳ 4" },
      ],
      documents: [],
      lastUpdated: null,
      updates: [{ date: "2026-10-26", label: "26.10", text: "עודכן ממכרז למכר רגיל" }],
    });

    assert.equal(noteOnly.showSale, true);
    assert.equal(noteOnly.showDetails, false);
    assert.equal(noteOnly.lawyerNote, "ניתן לתאם ביקור.");
    assert.equal(noteOnly.summary.length, 1);
    assert.equal(presentText(noteOnly.summary[0]?.source), "תב״ע, עמ׳ 2");
    assert.equal(noteOnly.showDocuments, false);
    assert.equal(noteOnly.lastUpdated, null);
    assert.equal(noteOnly.showUpdates, true);
    assert.equal(noteOnly.updates.length, 1);
  });

  it("shows the minimal mock as sale type plus two details and nothing else", () => {
    const minimal = mockPropertyData("minimal");
    const visible = visiblePropertySections({ saleKind: "regular", ...minimal });

    assert.equal(visible.showSale, true);
    assert.equal(visible.saleKind, "regular");
    assert.deepEqual(
      visible.details.map((item) => [item.label, item.value]),
      [
        ["הכנסה חודשית", 50000],
        ["דיירים מוגנים", "אין"],
      ],
    );
    assert.equal(visible.showLawyerNote, false);
    assert.equal(visible.showSummary, false);
    assert.equal(visible.showDocuments, false);
    assert.equal(visible.showUpdates, false);
    assert.equal(filledPropertyDetails(minimal.details).length, 2);
  });
});
