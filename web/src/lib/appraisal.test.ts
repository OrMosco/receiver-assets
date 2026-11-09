import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  apartmentPills,
  areaLabel,
  aspectsLabel,
  buildingPills,
  floorLabel,
  groupChecks,
  checkPresentation,
  legalChecks,
  occupancyView,
  shownChecks,
  parseAppraisalFacts,
  parseCheck,
  parseExtra,
  sourceLabel,
} from "./appraisal.ts";

/** Shaped like a PostgREST row of property_appraisal_facts_public: numerics as strings. */
const row = {
  property_id: "6e2c3a52-8a8e-4c1e-9a52-3f8d6f0b7a11",
  appraisal_date: "2026-10-06",
  appraised_value: null,
  occupancy: "vacant",
  floor: 1,
  building_floors: 5,
  building_units: 16,
  rooms: "4.0",
  registered_area_sqm: "98.40",
  gross_area_sqm: "105.00",
  aspects: ["west", "south"],
  building_position: "rear",
  finish_level: "renovated",
  parking_spaces: 1,
  parking_area_sqm: "15.00",
  storage_area_sqm: "9.70",
  year_built: null,
  tama38_year: 2018,
  has_elevator: true,
  has_mortgage: false,
  has_registry_notes: false,
  has_building_violations: false,
  completion_certificate_year: 2018,
  checks: [
    { group: "finish", label: "ריצוף גרניט פורצלן", status: "yes", page: 6 },
    { group: "finish", label: "מזגן מרכזי", status: "no" },
    { label: "גישה לנכים", status: "unknown" },
  ],
  extras: [{ group: "legal", label: "חלק ברכוש המשותף", value: "24/440", page: 13 }],
  field_sources: { floor: 6, occupancy: 2 },
  approved_at: "2026-11-08T12:00:00Z",
};

describe("parseAppraisalFacts", () => {
  it("parses a public view row, turning numeric strings into numbers", () => {
    const facts = parseAppraisalFacts(row);
    assert.ok(facts);
    assert.equal(facts.rooms, 4);
    assert.equal(facts.registered_area_sqm, 98.4);
    assert.equal(facts.storage_area_sqm, 9.7);
    assert.equal(facts.occupancy, "vacant");
    assert.equal(facts.appraised_value, null);
    assert.equal(facts.checks.length, 3);
    assert.equal(facts.checks[2].group, null);
    assert.deepEqual(facts.field_sources, { floor: 6, occupancy: 2 });
  });

  it("keeps air directions in compass order", () => {
    assert.deepEqual(parseAppraisalFacts(row)?.aspects, ["south", "west"]);
  });

  it("returns null without a property id and nulls out invalid values", () => {
    assert.equal(parseAppraisalFacts({ ...row, property_id: "" }), null);
    assert.equal(parseAppraisalFacts("nope"), null);
    const facts = parseAppraisalFacts({
      ...row,
      occupancy: "squatters",
      floor: 7,
      rooms: "3.3",
      aspects: ["up"],
      year_built: 1700,
      has_mortgage: "no",
      appraisal_date: "06/10/2026",
    });
    assert.ok(facts);
    assert.equal(facts.occupancy, null);
    assert.equal(facts.floor, null, "a floor above the building height is dropped");
    assert.equal(facts.rooms, null);
    assert.equal(facts.aspects, null);
    assert.equal(facts.year_built, null);
    assert.equal(facts.has_mortgage, null);
    assert.equal(facts.appraisal_date, null);
  });

  it("drops bad list items instead of failing the page", () => {
    const facts = parseAppraisalFacts({
      ...row,
      checks: [{ label: "ok", status: "yes" }, { label: "x", status: "maybe" }, "junk", { label: " ", status: "no" }],
      extras: "not a list",
      field_sources: { floor: 6, "Bad-Key": 3, occupancy: 0 },
    });
    assert.ok(facts);
    assert.deepEqual(facts.checks.map((check) => check.label), ["ok"]);
    assert.deepEqual(facts.extras, []);
    assert.deepEqual(facts.field_sources, { floor: 6 });
  });
});

describe("parseCheck and parseExtra", () => {
  it("match the database shape rules", () => {
    assert.ok(parseCheck({ label: "דלת פלדלת", status: "yes" }));
    assert.equal(parseCheck({ label: "x", status: "yes", note: "extra key" }), null);
    assert.equal(parseCheck({ label: "x", status: "yes", page: 1.5 }), null);
    assert.equal(parseCheck({ label: "x".repeat(81), status: "yes" }), null);
    assert.equal(parseCheck({ label: "x", status: "flagged" }), null, "flagged is display-only");
    assert.ok(parseExtra({ label: "זיקת הנאה", value: "מעבר ומפרץ חניה" }));
    assert.equal(parseExtra({ label: "x", value: 5 }), null);
    assert.equal(parseExtra({ label: "x", value: "y", group: "" }), null);
  });
});

describe("labels", () => {
  it("formats area, floor, and air directions", () => {
    assert.equal(areaLabel(98.4, 105), "98.4 מ״ר רשום · 105 ברוטו");
    assert.equal(areaLabel(null, 105), "105 מ״ר ברוטו");
    assert.equal(areaLabel(null, null), null);
    assert.equal(floorLabel(1, 5), "1 / 5");
    assert.equal(floorLabel(0, null), "קרקע");
    assert.equal(floorLabel(null, 5), null);
    assert.equal(aspectsLabel(["south", "west"]), "דרום ומערב");
    assert.equal(aspectsLabel(["north", "east", "west"]), "צפון, מזרח ומערב");
    assert.equal(aspectsLabel(null), null);
  });

  it("describes occupancy with a tone for the status dot", () => {
    assert.equal(occupancyView("vacant").short, "לא מאוכלס");
    assert.equal(occupancyView("occupied").tone, "destructive");
    assert.equal(occupancyView(null).long, "מצב התפוסה לא צוין");
  });

  it("turns the legal columns into checks, with unknown when not stated", () => {
    const facts = parseAppraisalFacts(row);
    assert.ok(facts);
    assert.deepEqual(
      legalChecks(facts).map((check) => [check.label, check.status]),
      [
        ["אין משכנתאות", "yes"],
        ["אין הערות רשם", "yes"],
        ["אין חריגות בנייה", "yes"],
        ["תעודת גמר · 2018", "yes"],
      ],
    );
    const unknown = legalChecks({
      ...facts,
      has_mortgage: true,
      has_registry_notes: null,
      completion_certificate_year: null,
    });
    assert.deepEqual(
      unknown.map((check) => [check.label, check.status]),
      [
        ["רשומה משכנתא", "flagged"],
        ["הערות רשם", "unknown"],
        ["אין חריגות בנייה", "yes"],
        ["תעודת גמר", "unknown"],
      ],
    );
    const raised = legalChecks({
      ...facts,
      has_mortgage: true,
      has_registry_notes: true,
      has_building_violations: true,
    });
    assert.deepEqual(
      raised.map((check) => [check.label, check.status]),
      [
        ["רשומה משכנתא", "flagged"],
        ["יש הערות רשם", "flagged"],
        ["קיימות חריגות בנייה", "flagged"],
        ["תעודת גמר · 2018", "yes"],
      ],
    );
  });

  it("warns on a raised legal flag and strikes through only an absent feature", () => {
    assert.deepEqual(checkPresentation("flagged"), { sr: "שים לב: ", strike: false, visible: true });
    assert.deepEqual(checkPresentation("no"), { sr: "אין: ", strike: true, visible: true });
    assert.equal(checkPresentation("yes").sr, "יש: ");
    assert.equal(checkPresentation("yes").visible, true);
    assert.equal(checkPresentation("yes").strike, false);
    assert.equal(checkPresentation("unknown").visible, false);
  });

  it("omits a check the appraisal did not state", () => {
    const facts = parseAppraisalFacts(row);
    assert.ok(facts);
    const mixed = legalChecks({
      ...facts,
      has_mortgage: true,
      has_registry_notes: null,
      has_building_violations: false,
      completion_certificate_year: null,
    });
    assert.deepEqual(
      shownChecks(mixed).map((check) => [check.label, check.status]),
      [
        ["רשומה משכנתא", "flagged"],
        ["אין חריגות בנייה", "yes"],
      ],
    );
    assert.deepEqual(
      shownChecks([
        { status: "yes" as const, label: "ריצוף" },
        { status: "unknown" as const, label: "גישה לנכים" },
        { status: "no" as const, label: "מזגן מרכזי" },
      ]).map((check) => check.label),
      ["ריצוף", "מזגן מרכזי"],
    );
  });

  it("builds the apartment and building pills, skipping missing values", () => {
    const facts = parseAppraisalFacts(row);
    assert.ok(facts);
    assert.deepEqual(apartmentPills(facts), [
      "משופצת",
      "כיווני אוויר: דרום ומערב",
      "דירה בעורף הבניין",
      "חניה צמודה · 15 מ״ר",
      "מחסן צמוד · 9.7 מ״ר",
    ]);
    assert.deepEqual(buildingPills(facts), ["תמ״א 38 · 2018", "5 קומות · 16 יח״ד", "מעלית"]);
    const empty = parseAppraisalFacts({ property_id: row.property_id });
    assert.ok(empty);
    assert.deepEqual(apartmentPills(empty), []);
    assert.deepEqual(buildingPills(empty), []);
  });

  it("groups checks in first-seen order and cites the source page", () => {
    const facts = parseAppraisalFacts(row);
    assert.ok(facts);
    assert.deepEqual(
      groupChecks(facts.checks).map((group) => [group.group, group.items.length]),
      [
        ["finish", 2],
        ["other", 1],
      ],
    );
    assert.equal(sourceLabel(facts, "floor"), "לפי השמאות, עמ׳ 6");
    assert.equal(sourceLabel(facts, "rooms"), "לפי השמאות");
  });
});
