import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { MockPropertyDetails } from "../../mocks/property-page/details.ts";
import { DEMO_LISTING_IDS, type MockComp, type MockProperty } from "../../mocks/property-page/types.ts";
import { parseAccessMode, MOCK_PAGE_LOCKED_BY_DEFAULT } from "./locks.ts";
import { redactPersonal, displayDocumentName, formatDotDate, glueUnits, parcelNoteRemainder, publicAddress, rangeEndsFit, sameParcelNumbers, splitParcelTitle, streetName, floorIsAmbiguous, sizeIsPlot } from "./text.ts";
import { buildMockPropertyView, keepDisplayComp } from "./view.ts";

const dir = new URL("../../mocks/property-page/", import.meta.url);
const properties = JSON.parse(readFileSync(new URL("properties.json", dir), "utf8")) as MockProperty[];
const detailsFile = JSON.parse(readFileSync(new URL("property-details.json", dir), "utf8")) as Record<string, MockPropertyDetails>;
const comps = JSON.parse(readFileSync(new URL("comps.json", dir), "utf8")) as MockComp[];

function property(id: string): MockProperty {
  const row = properties.find((item) => item.id === id);
  assert.ok(row);
  return row;
}

function viewOf(id: string, tab: string | null = null) {
  const row = property(id);
  const lng = row.lng ?? 0;
  const lat = row.lat ?? 0;
  return buildMockPropertyView({
    property: row,
    details: detailsFile[id] ?? null,
    comps: comps.filter((comp) => comp.listing_id === id),
    parcel:
      row.has_polygon && row.lng != null && row.lat != null
        ? {
            type: "Feature",
            id: row.id,
            properties: { listing_id: row.id, parcel_objectid: row.parcel_objectid, match_method: row.match_method },
            geometry: {
              type: "MultiPolygon",
              coordinates: [
                [
                  [
                    [lng, lat],
                    [lng + 0.001, lat],
                    [lng, lat + 0.001],
                    [lng, lat],
                  ],
                ],
              ],
            },
          }
        : null,
    requestedTab: tab,
  });
}

describe("text helpers", () => {
  it("strips phones and debtor names from titles", () => {
    const cleaned = redactPersonal('דירה בהודיה | טלפון נוסף: 08-1234567');
    assert.equal(cleaned.includes("08-"), false);
    assert.equal(cleaned.includes("1234567"), false);
    assert.equal(redactPersonal("החייב: ישראל ישראלי, חכירה").includes("ישראל"), false);
    assert.equal(redactPersonal('ת.ז. 123456789').includes("123456789"), false);
    assert.match(redactPersonal('רשומה ע"ש החברה הבונה'), /החברה הבונה/);
  });

  it("formats dates as dd.mm.yyyy in Jerusalem", () => {
    assert.equal(formatDotDate("2026-04-26"), "26.04.2026");
    assert.equal(formatDotDate("2026-11-04 12:30:00+00"), "04.11.2026");
  });

  it("drops the house number and keeps the street", () => {
    assert.equal(publicAddress("משה רינת 14, חולון", "חולון"), "משה רינת, חולון");
    assert.equal(publicAddress("רפאל סוויסה 20ב, מזכרת בתיה", "מזכרת בתיה"), "רפאל סוויסה, מזכרת בתיה");
    assert.equal(publicAddress("כינור דויד, חד נס", "חד נס"), "כינור דויד, חד נס");
    assert.equal(publicAddress("שאול אביגור 27/4, ירושלים", "ירושלים"), "שאול אביגור, ירושלים");
  });

  it("moves a gush parenthesis off the title so the closing paren cannot wrap alone", () => {
    const hadNes = splitParcelTitle("נכס במושב חד נס (גוש 201045 חלקה 121, מגרש 334)");
    assert.equal(hadNes.main, "נכס במושב חד נס");
    assert.equal(hadNes.parcelNote, "גוש 201045 חלקה 121, מגרש 334");
    const holon = splitParcelTitle('דירת 5 חדרים, מכרז 7/2026 (גוש 6874 חלקה 99)');
    assert.equal(holon.parcelNote, "גוש 6874 חלקה 99");
    assert.equal(holon.main.includes(")"), false);
    const nir = splitParcelTitle("דירה בקומה א' (גוש 6712 חלקה 254/4) - מכירה ע\"י ב\"כ הבעלים");
    assert.equal(nir.main.endsWith("-"), false);
    assert.equal(nir.main.includes(" -"), false);
    assert.match(nir.main, /דירה בקומה א'/);
    assert.match(nir.main, /מכירה/);
  });

  it("glues a number to מ״ר and ₪", () => {
    assert.equal(glueUnits('כ-118 מ"ר').includes("118 מ"), false);
    assert.equal(glueUnits('כ-118 מ"ר').includes("118\u00A0מ"), true);
    assert.equal(glueUnits("3,245,000 ₪").includes("000 ₪"), false);
  });

  it("treats 254/4 and תת-חלקה 4 as the same parcel and keeps a plot number", () => {
    assert.equal(sameParcelNumbers("גוש 6712 חלקה 254/4", "גוש 6712 חלקה 254 תת-חלקה 4"), true);
    assert.equal(sameParcelNumbers("גוש 201045 חלקה 121, מגרש 334", "גוש 201045 חלקה 121"), true);
    assert.equal(sameParcelNumbers("גוש 1 חלקה 2", "גוש 1 חלקה 3"), false);
    assert.deepEqual(parcelNoteRemainder("גוש 201045 חלקה 121, מגרש 334"), { plot: "334", rest: null });
    assert.deepEqual(parcelNoteRemainder("גוש 2251 חלקה 37, מגרש 134א'"), { plot: "134א", rest: null });
    assert.equal(rangeEndsFit(0, 0.67, "26,794 ₪", "32,201 ₪"), false);
    assert.equal(rangeEndsFit(0.15, 0.85, "1", "2"), true);
  });

  it("keeps a meaningful file name and replaces a generic name or a surname", () => {
    const nir = { street: "ניר", city: "פתח תקווה" };
    const kept = displayDocumentName("פטור מהיטל השבחה- ניר 17.pdf", "מסמך", nir);
    assert.match(kept ?? "", /פטור מהיטל השבחה/);
    assert.equal(kept?.includes("doc"), false);
    assert.equal(displayDocumentName("שמאות פרטוש ללא מחיר.pdf", "שומת שמאי", { street: "רפאל סוויסה", city: "מזכרת בתיה" }), "שמאות");
    assert.equal(displayDocumentName("doc07380820261022111048.pdf", "מסמך"), "מסמך");
    assert.equal(displayDocumentName("scan_00421.pdf", "נסח טאבו"), "נסח טאבו");
    assert.equal(displayDocumentName("untitled.pdf", "מסמך"), "מסמך");

    const telAviv = { street: "צלילי חנינא", city: "תל אביב-יפו" };
    assert.match(displayDocumentName("דף הנחיות והוראות למציע - צלילי חנינא תל אביב.pdf", "מסמך", telAviv) ?? "", /הנחיות/);
    assert.match(displayDocumentName("הסכם מכר - צלילי חנינא תל אביב.pdf", "מסמך", telAviv) ?? "", /הסכם מכר/);
    assert.match(displayDocumentName("נסח טאבו - צלילי חנינא.pdf", "נסח טאבו", telAviv) ?? "", /נסח טאבו/);
    const glitzen = { street: "גליצנשטיין", city: "תל אביב-יפו" };
    assert.match(displayDocumentName("הסכם מכר - גליצנשטיין.pdf", "מסמך", glitzen) ?? "", /הסכם מכר/);
    assert.match(displayDocumentName("נסח טאבו - גליצנשטיין.pdf", "נסח טאבו", glitzen) ?? "", /נסח טאבו/);

    const haifa = { street: "אורן", city: "חיפה" };
    assert.match(displayDocumentName("דף הנחיות והוראות למציע - האורן חיפה.pdf", "מסמך", haifa) ?? "", /הנחיות/);
    assert.match(displayDocumentName("הסכם מכר - האורן חיפה.pdf", "מסמך", haifa) ?? "", /הסכם מכר/);
    assert.match(displayDocumentName("נסח טאבו - האורן חיפה.pdf", "נסח טאבו", haifa) ?? "", /נסח טאבו/);

    const nisan = { street: "אברהם ניסן", city: "ירושלים" };
    assert.match(displayDocumentName("אברהם ניסן 10 הסכם מכר למכרז (1).pdf", "מסמך", nisan) ?? "", /הסכם מכר/);
    assert.match(displayDocumentName("אברהם ניסן 10 הערכת שמאי ללא מחיר.pdf", "שומת שמאי", nisan) ?? "", /הערכת שמאי/);
    assert.match(displayDocumentName("נסח טאבו אברהם ניסן - 12.10.26.pdf", "נסח טאבו", nisan) ?? "", /נסח טאבו/);
    assert.equal(displayDocumentName("שמאות.pdf", "שומת שמאי"), "שמאות");
  });
});

describe("mock property view", () => {
  it("shows the open Holon page with features and without empty rows", () => {
    const opened = viewOf(DEMO_LISTING_IDS.full);
    assert.match(opened.heading, /גוש 6874/);
    assert.equal(opened.address, "משה רינת 14, חולון");
    assert.equal(opened.basic.street, "משה רינת");
    assert.equal(opened.basic.city, "חולון");
    assert.match(opened.basic.size ?? "", /118/);
    assert.equal(opened.basic.rooms, "5");
    assert.equal(opened.basic.auction != null, true);
    assert.equal(opened.legal.state, "hidden");
    assert.equal(opened.documents, null);
    assert.equal(opened.tabs.some((tab) => tab.id === "documents"), false);
    assert.equal(opened.headingNote, null);
    assert.equal(opened.headingMain.includes("גוש"), false);
    assert.equal(opened.tabs.find((tab) => tab.id === "deals")?.shortLabel, "עסקאות");
    assert.equal(opened.features.some((cell) => cell.label === "חניה"), true);
    assert.equal(opened.features.some((cell) => cell.label === "מרפסת"), false);
    assert.equal(JSON.stringify(opened.tabs).includes("קרדיט"), false);
  });

  it("shows Holon's estimate and comps on the open deals tab", () => {
    const opened = viewOf(DEMO_LISTING_IDS.full, "deals");
    assert.match(opened.heading, /גוש 6874/);
    assert.equal(opened.address, "משה רינת 14, חולון");
    assert.equal(opened.prices[0]?.value?.includes("3,245,000") || opened.prices[0]?.value?.includes("3245000"), true);
    assert.equal(opened.activeTab, "deals");
    assert.ok(opened.deals);
    if (!opened.deals) return;
    assert.equal(opened.deals.estimate.state, "open");
    if (opened.deals.estimate.state !== "open") return;
    assert.equal(opened.deals.estimate.label, "הערכה גסה לפי עסקאות באזור");
    assert.equal(opened.deals.estimate.note, "לפי חציון ₪ למ״ר בעסקאות בגודל דומה באזור (או כל העסקאות כשאין מספיק), כפול שטח הנכס");
    assert.match(opened.deals.estimate.disclaimer, /אינה שומת שמאי/);
    assert.ok(opened.deals.ppsqm);
    if (opened.deals.ppsqm?.bandStart != null && opened.deals.ppsqm.bandEnd != null && opened.deals.ppsqm.marker != null) {
      assert.ok(opened.deals.ppsqm.bandStart <= opened.deals.ppsqm.marker);
      assert.ok(opened.deals.ppsqm.marker <= opened.deals.ppsqm.bandEnd);
      assert.ok(opened.deals.ppsqm.bandEnd <= 1);
      assert.match(opened.deals.ppsqm.rangeLine ?? "", /26,794–32,201/);
      assert.match(opened.deals.ppsqm.medianMark ?? "", /29,336/);
    }
    assert.equal(opened.deals.similarComps.length, 5);
    assert.equal(opened.deals.sameParcel.state, "none");
    assert.equal(opened.deals.similarComps[0]?.rooms, "5 חדרים");
    const receiver = JSON.stringify(opened.auction?.receiver);
    assert.match(receiver, /073-3926818/);
  });

  it("hides the map and the deals tab when both are missing", () => {
    const view = viewOf(DEMO_LISTING_IDS.noPolygon, "location");
    assert.equal(view.location, null);
    assert.equal(view.deals, null);
    assert.equal(view.activeTab, "overview");
    assert.ok(view.keyFacts.some((fact) => fact.label === "חדרים"));
    assert.equal(view.stats.length < 2, true);
    assert.equal(JSON.stringify(view.tabs).includes("מפה"), false);
  });

  it("keeps Had Nes on the map and gives the overview its known facts", () => {
    const view = viewOf(DEMO_LISTING_IDS.noDeals);
    assert.ok(view.location?.map?.parcel);
    assert.equal(view.deals, null);
    assert.equal(view.tabs.some((tab) => tab.id === "deals"), false);
    assert.equal(view.tabs.some((tab) => tab.id === "location"), true);
    assert.equal(view.tabs[0]?.id, "overview");
    assert.ok(view.keyFacts.some((fact) => fact.label === "עיר" && fact.value === "חד נס"));
    assert.ok(view.keyFacts.some((fact) => fact.value.includes("גוש 201045")));
    assert.equal(view.headingNote, null);
    assert.ok(view.keyFacts.some((fact) => fact.label === "מגרש" && fact.value === "334"));
  });

  it("uses the parcel gush for a point match", () => {
    const view = viewOf(DEMO_LISTING_IDS.approximate);
    assert.equal(view.location?.parcel.state, "open");
    if (view.location?.parcel.state !== "open") return;
    assert.equal(view.location.parcel.value.line, "גוש 5734 חלקה 49");
    assert.equal(view.location.parcel.value.approximate, true);
    assert.equal(view.location.map?.markerLabel, "מיקום החלקה משוער");
    assert.equal(view.location.parcel.value.line.includes("חלקה 48"), false);
  });

  it("opens the richest appraisal with documents, floor, and legal rows", () => {
    const opened = viewOf(DEMO_LISTING_IDS.rich);
    assert.equal(opened.stats.some((stat) => stat.label === "קומה" && stat.value === "1" && stat.suffix === " / 5"), true);
    assert.equal(opened.legal.state, "open");
    assert.ok(opened.features.length >= 4);
    assert.ok(opened.documents && opened.documents.names.length > 1);
    assert.equal(JSON.stringify(opened.documents).includes("http"), false);
    assert.match(JSON.stringify(opened.auction?.receiver), /073-7505404/);
    assert.equal(opened.headingNote, null);
    assert.match(opened.deals?.sameParcelListTitle ?? "", /^עסקאות קודמות בחלקה · \d{4}(?:–\d{4})?$/);
    assert.ok(opened.keyFacts.some((fact) => fact.value.includes("תת-חלקה 4")));
    assert.equal(JSON.stringify(opened.keyFacts).includes("254/4"), false);
  });

  it("lists Mazkeret Batya same-parcel comps separately", () => {
    const view = viewOf(DEMO_LISTING_IDS.sameParcel);
    assert.ok(view.deals);
    if (!view.deals) return;
    assert.equal(view.deals.sameParcel.state, "stats");
    assert.ok(view.deals.sameParcelComps.length > 0);
    assert.ok(view.deals.similarComps.length > 0);
    const sameKeys = new Set(view.deals.sameParcelComps.map((row) => `${row.date}|${row.amount}`));
    assert.equal(view.deals.similarComps.some((row) => sameKeys.has(`${row.date}|${row.amount}`)), false);
  });

  it("shows Even Yehuda's two minimum prices and hides Jerusalem's floor", () => {
    const even = viewOf("40aeec65-5749-4d7d-baa7-26f5968bdc5c");
    assert.equal(even.prices.length, 2);
    assert.match(even.prices.map((price) => price.value).join(" "), /3,940,000|3940000/);
    assert.match(even.prices.map((price) => price.value).join(" "), /3,690,000|3690000/);

    const jerusalem = viewOf("c8db69e2-c75d-43c5-b884-1deea15b1e00");
    assert.equal(jerusalem.stats.some((stat) => stat.label === "קומה"), false);
    assert.equal(floorIsAmbiguous(detailsFile["c8db69e2-c75d-43c5-b884-1deea15b1e00"].notes), true);
    const shown = [...(jerusalem.deals?.similarComps ?? []), ...(jerusalem.deals?.sameParcelComps ?? [])];
    assert.equal(shown.some((row) => row.area === "1\u00A0מ״ר"), false);
    assert.equal(shown.some((row) => row.amount.includes("141,000,000") || row.amount.includes("141000000")), false);
  });


  it("labels Bnei Ayish size as plot area and hides the rough estimate", () => {
    const id = "fa65da1a-1a5f-48b5-ac8e-a8b2d168dc4c";
    assert.equal(sizeIsPlot(detailsFile[id].notes), true);
    const view = viewOf(id);
    assert.equal(view.stats.some((stat) => stat.label === "מ״ר מגרש"), true);
    assert.equal(view.stats.some((stat) => stat.label === "מ״ר"), false);
    assert.ok(view.deals);
    if (!view.deals) return;
    assert.equal(view.deals.estimate.state, "hidden");
    assert.equal(view.deals.similarListTitle, "עסקאות קרובות");
    assert.equal(view.deals.similarComps.some((row) => row.area === "1\u00A0מ״ר"), false);
    assert.equal(view.headingNote, null);
    assert.ok(view.keyFacts.some((fact) => fact.label === "מגרש" && fact.value === "134א"));
    assert.equal(keepDisplayComp({ asset_area: 1, deal_amount: 1000 }, "plot"), false);
    assert.equal(keepDisplayComp({ asset_area: 80, deal_amount: 141_000_000 }, "apartment"), false);
    assert.equal(keepDisplayComp({ asset_area: 80, deal_amount: 141_000_000 }, "plot"), true);
  });

  it("drops a title parcel that disagrees with the displayed parcel", () => {
    const modiin = viewOf("6e71e826-f877-4db1-8bdc-2094981956c8");
    assert.equal(modiin.headingNote, null);
    assert.ok(modiin.keyFacts.some((fact) => fact.value.includes("5734") && fact.value.includes("49")));
    assert.equal(JSON.stringify(modiin.keyFacts).includes("חלקה 48"), false);
  });

  it("hides an active status once the auction date has passed", () => {
    const rishon = viewOf("0f217bd4-0624-4ed0-8722-c033dd734761");
    assert.equal(rishon.deals?.similarListTitle, "עסקאות קרובות");
    assert.ok(rishon.auction?.when);
    if (rishon.auction?.when && rishon.auction.when.days != null && rishon.auction.when.days < 0) {
      assert.equal(rishon.auction.status, null);
    }
  });

  it("keeps the page open unless the pre-purchase query is set", () => {
    assert.equal(MOCK_PAGE_LOCKED_BY_DEFAULT, false);
    assert.equal(parseAccessMode(null), "opened");
    assert.equal(parseAccessMode("locked"), "locked");
    assert.equal(parseAccessMode("guest"), "opened");
    const holon = viewOf(DEMO_LISTING_IDS.full);
    assert.equal(streetName("משה רינת 14, חולון"), "משה רינת");
    assert.equal(holon.basic.street?.includes("14"), false);
    assert.equal(JSON.stringify(holon.basic).includes("6874"), false);
  });
});
