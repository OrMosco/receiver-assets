import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatDate, formatShekel } from "./format.ts";
import { extraInfoBlocks, fileGlyphKind, parseExtraInfo } from "./extra-info.ts";
import { formatPropertyDetailValue } from "./property-details.ts";
import { benYehudaExtraInfo, otherExtraInfo } from "./mock-property-extra-info.ts";

describe("parseExtraInfo", () => {
  it("returns null when extra info is missing or has no surviving sections", () => {
    assert.equal(parseExtraInfo(undefined), null);
    assert.equal(parseExtraInfo(null), null);
    assert.equal(parseExtraInfo("שמאות"), null);
    assert.equal(parseExtraInfo({}), null);
    assert.equal(parseExtraInfo({ sections: [] }), null);
    assert.equal(parseExtraInfo({ updatedAt: "2026-10-26" }), null);
    assert.equal(parseExtraInfo({ files: [], timeline: [] }), null);
    assert.equal(parseExtraInfo({ sections: "לא מערך", files: [{ title: "", href: "" }] }), null);
    assert.equal(
      parseExtraInfo({
        updatedAt: "2026-10-26",
        sections: [{ id: "empty", title: "שמאות", kind: "facts", items: [] }],
      }),
      null,
    );
  });

  it("skips empty items and empty sections, and keeps zero", () => {
    const parsed = parseExtraInfo({
      sections: [
        {
          title: "ריק",
          kind: "facts",
          items: [
            { label: "שטח רשום", value: null, type: "area" },
            { label: "הערה", value: "   ", type: "text" },
            { label: "", value: 1, type: "number" },
          ],
        },
        {
          title: "נשאר",
          kind: "facts",
          items: [
            { label: "קומות", value: 0, type: "number" },
            { label: "דיירים", value: "אין", type: "text" },
          ],
        },
        { title: "   ", kind: "note", items: [{ text: "יש טקסט" }] },
        { title: "הערה ריקה", kind: "note", items: [{ text: "  " }, ""] },
      ],
    });
    assert.ok(parsed);
    assert.deepEqual(
      parsed.sections.map((section) => section.title),
      ["נשאר"],
    );
    const facts = parsed.sections[0];
    assert.equal(facts?.kind, "facts");
    if (facts?.kind !== "facts") return;
    assert.equal(facts.items[0]?.value, 0);
    assert.equal(formatPropertyDetailValue(facts.items[0].value, facts.items[0].type), "0");
  });

  it("keeps free-text titles in the given order", () => {
    const parsed = parseExtraInfo(benYehudaExtraInfo);
    assert.ok(parsed);
    assert.deepEqual(
      parsed.sections.map((section) => section.title),
      ["שמאות", "נתוני מגרש", "חשוב לדעת", "תקציר מסמכים"],
    );
    assert.deepEqual(
      extraInfoBlocks(parsed).map((block) => (block.type === "section" ? block.section.title : block.type)),
      ["updatedAt", "שמאות", "נתוני מגרש", "חשוב לדעת", "תקציר מסמכים", "files", "timeline"],
    );
    assert.equal(parsed.files.length, 2);
    assert.equal(parsed.timeline.length, 3);
    assert.match(parsed.updatedAtLabel ?? "", /2026/);
    assert.equal(parsed.updatedAtLabel, formatDate("2026-10-26"));
  });

  it("drops a null fact and a blank note from the default payload", () => {
    const parsed = parseExtraInfo(benYehudaExtraInfo);
    assert.ok(parsed);
    const appraisal = parsed.sections[0];
    const note = parsed.sections[2];
    assert.equal(appraisal?.kind, "facts");
    assert.equal(note?.kind, "note");
    if (appraisal?.kind !== "facts" || note?.kind !== "note") return;
    assert.equal(
      appraisal.items.some((item) => item.label === "שטח רשום"),
      false,
    );
    assert.equal(appraisal.sourceLabel, "שמאות, עמ׳ 4");
    assert.equal(note.items.length, 1);
    assert.match(note.items[0]?.text ?? "", /אליאב זכרוביץ/);
    const income = appraisal.items[0];
    assert.ok(income);
    assert.equal(formatPropertyDetailValue(income.value, income.type), formatShekel(50000));
  });

  it("formats a date fact and leaves an unparseable date as written", () => {
    const parsed = parseExtraInfo({
      sections: [
        {
          title: "תאריכים",
          kind: "facts",
          items: [
            { label: "מדידה", value: "2026-10-26", type: "date" },
            { label: "הערה", value: "לא ידוע", type: "date" },
            { label: "מטבע", value: "לפי שמאות", type: "currency" },
          ],
        },
      ],
    });
    assert.ok(parsed);
    const section = parsed.sections[0];
    assert.equal(section?.kind, "facts");
    if (section?.kind !== "facts") return;
    const measured = formatPropertyDetailValue(section.items[0]!.value, section.items[0]!.type);
    assert.match(measured, /26/);
    assert.match(measured, /2026/);
    assert.notEqual(measured, "2026-10-26");
    assert.equal(section.items[1]?.type, "date");
    assert.equal(section.items[2]?.type, "text");
    assert.equal(section.items[2]?.value, "לפי שמאות");
  });

  it("falls back to facts for an unknown kind and skips a kind that is not facts", () => {
    const parsed = parseExtraInfo(otherExtraInfo);
    assert.ok(parsed);
    assert.deepEqual(
      parsed.sections.map((section) => section.title),
      ["נתוני טאבו", "סיכום ביקור", "היתרים"],
    );
    assert.equal(parsed.sections[0]?.kind, "facts");
    assert.equal(parsed.files[0]?.title, "צילום חזית");
    assert.equal(parsed.timeline[0]?.text, "נוסף צילום חזית.");
    assert.equal(
      parsed.sections.some((section) => section.title === "לא לשימוש"),
      false,
    );
    assert.deepEqual(
      extraInfoBlocks(parsed).map((block) => block.type),
      ["updatedAt", "section", "section", "section", "files", "timeline"],
    );
  });

  it("uses an item source and omits a blank source chip", () => {
    const parsed = parseExtraInfo({
      sections: [
        {
          title: "תקציר",
          kind: "summary",
          source: { doc: "שמאות", page: "7א" },
          items: [
            { text: "שורה עם מקור משלה.", source: { doc: "נסח", page: 1 } },
            { text: "שורה בלי מקור." },
            { text: "שורה עם מקור ריק.", source: { doc: "  " } },
          ],
        },
      ],
    });
    assert.ok(parsed);
    const section = parsed.sections[0];
    assert.equal(section?.kind, "summary");
    if (section?.kind !== "summary") return;
    assert.equal(section.sourceLabel, "שמאות, עמ׳ 7א");
    assert.equal(section.items[0]?.sourceLabel, "נסח, עמ׳ 1");
    assert.equal(section.items[1]?.sourceLabel, "שמאות, עמ׳ 7א");
    assert.equal(section.items[2]?.sourceLabel, "שמאות, עמ׳ 7א");
  });

  it("keeps a timeline entry that has text only, and files without sections", () => {
    const parsed = parseExtraInfo({
      timeline: [{ text: "עודכן הסטטוס." }, { date: "2026-10-26", label: "   ", text: "" }],
      files: [{ title: "נספח", href: "/mock/files/note.pdf", fileType: "pdf" }],
    });
    assert.ok(parsed);
    assert.equal(parsed.sections.length, 0);
    assert.equal(parsed.timeline.length, 1);
    assert.equal(parsed.timeline[0]?.label, null);
    assert.equal(parsed.timeline[0]?.dateTime, null);
    assert.equal(parsed.timeline[0]?.text, "עודכן הסטטוס.");
    assert.deepEqual(
      extraInfoBlocks(parsed).map((block) => block.type),
      ["files", "timeline"],
    );
  });

  it("rejects an unsafe file href and does not treat a files section as downloads", () => {
    const parsed = parseExtraInfo({
      sections: [
        {
          id: "files",
          title: "קבצים",
          kind: "files",
          items: [
            { title: "תקין", href: "/mock/files/apartment-areas.pdf", fileType: "pdf" },
            { title: "חסום", href: "javascript:alert(1)", fileType: "pdf" },
          ],
        },
        { id: "files", title: "עוד", kind: "note", items: ["שורה"] },
      ],
      files: [
        { title: "תקין", href: "/mock/files/apartment-areas.pdf", fileType: "pdf" },
        { title: "חסום", href: "javascript:alert(1)", fileType: "pdf" },
      ],
    });
    assert.ok(parsed);
    assert.deepEqual(
      parsed.sections.map((section) => section.title),
      ["עוד"],
    );
    assert.equal(parsed.files.length, 1);
    assert.equal(parsed.files[0]?.href, "/mock/files/apartment-areas.pdf");
    assert.equal(fileGlyphKind(parsed.files[0]?.fileType ?? null, parsed.files[0]?.href ?? ""), "pdf");
    assert.equal(fileGlyphKind("xlsx", "/mock/files/rights-calculation.xlsx"), "sheet");
  });
});
