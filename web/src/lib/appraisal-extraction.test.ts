import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  APPRAISAL_OUTPUT_SCHEMA,
  EXTRACTOR_MODEL,
  EXTRACTOR_VERSION,
  SOURCED_FIELDS,
  isExtractable,
  toFactsInsert,
} from "./appraisal-extraction.ts";

const PROPERTY = "6e2c3a52-8a8e-4c1e-9a52-3f8d6f0b7a11";
const DOCUMENT = "0b6f1d2e-3c4a-4b5d-8e9f-1a2b3c4d5e6f";

/** What the model returns for the נחום ניר 17 appraisal, shaped by the schema. */
function modelOutput(overrides: Record<string, unknown> = {}) {
  const base: Record<string, unknown> = Object.fromEntries(SOURCED_FIELDS.map((field) => [field, null]));
  return {
    ...base,
    appraisal_date: "2026-10-06",
    occupancy: "vacant",
    floor: 1,
    building_floors: 5,
    building_units: 16,
    rooms: 4,
    registered_area_sqm: 98.4,
    gross_area_sqm: 105,
    aspects: ["south", "west"],
    building_position: "rear",
    finish_level: "renovated",
    parking_spaces: 1,
    parking_area_sqm: 15,
    storage_area_sqm: 9.7,
    tama38_year: 2018,
    has_elevator: true,
    has_mortgage: false,
    has_registry_notes: false,
    has_building_violations: false,
    completion_certificate_year: 2018,
    checks: [
      { group: "finish", label: "ריצוף גרניט פורצלן", status: "yes", page: 6 },
      { group: "finish", label: "מזגן מרכזי", status: "no", page: 6 },
    ],
    extras: [{ group: "legal", label: "חלק ברכוש המשותף", value: "24/440", page: 13 }],
    field_pages: [
      { field: "occupancy", page: 2 },
      { field: "floor", page: 6 },
      { field: "has_mortgage", page: 13 },
    ],
    ...overrides,
  };
}

describe("toFactsInsert", () => {
  it("turns model output into an insert row with extractor fields and sources", () => {
    const result = toFactsInsert(modelOutput(), PROPERTY, DOCUMENT);
    assert.ok(result.ok);
    const { row, dropped } = result;
    assert.equal(row.property_id, PROPERTY);
    assert.equal(row.source_document_id, DOCUMENT);
    assert.equal(row.extractor, EXTRACTOR_MODEL);
    assert.equal(row.extractor_version, EXTRACTOR_VERSION);
    assert.equal(row.occupancy, "vacant");
    assert.equal(row.registered_area_sqm, 98.4);
    assert.deepEqual(row.field_sources, { occupancy: 2, floor: 6, has_mortgage: 13 });
    assert.equal(row.checks.length, 2);
    assert.equal("approved_at" in row, false);
    assert.deepEqual(dropped, { checks: 0, extras: 0, fields: 0 });
  });

  it("drops values that break a rule to null, with their page, and counts them", () => {
    const result = toFactsInsert(
      modelOutput({
        floor: 9, // above building_floors: 5
        occupancy: "squatters",
        checks: [{ group: "finish", label: "", status: "yes", page: 6 }],
        field_pages: [
          { field: "floor", page: 6 },
          { field: "occupancy", page: 2 },
          { field: "not_a_column", page: 3 },
        ],
      }),
      PROPERTY,
      DOCUMENT,
    );
    assert.ok(result.ok);
    assert.equal(result.row.floor, null);
    assert.equal(result.row.occupancy, null);
    assert.deepEqual(result.row.field_sources, {});
    assert.deepEqual(result.dropped, { checks: 1, extras: 0, fields: 2 });
  });

  it("refuses output that is not an object", () => {
    assert.equal(toFactsInsert([], PROPERTY, DOCUMENT).ok, false);
    assert.equal(toFactsInsert("text", PROPERTY, DOCUMENT).ok, false);
  });
});

describe("schema and documents", () => {
  it("requires every property, so the model never omits a key", () => {
    assert.deepEqual(
      [...APPRAISAL_OUTPUT_SCHEMA.required].sort(),
      Object.keys(APPRAISAL_OUTPUT_SCHEMA.properties).sort(),
    );
    assert.equal(APPRAISAL_OUTPUT_SCHEMA.additionalProperties, false);
  });

  it("extracts appraisal and tender PDFs and images within the size limit", () => {
    const doc = { id: DOCUMENT, property_id: PROPERTY, doc_type: "appraisal", mime_type: "application/pdf", size_bytes: 2_000_000 };
    assert.equal(isExtractable(doc), true);
    assert.equal(isExtractable({ ...doc, doc_type: "tender", mime_type: "image/jpeg" }), true);
    assert.equal(isExtractable({ ...doc, doc_type: "registry_extract" }), false);
    assert.equal(isExtractable({ ...doc, mime_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), false);
    assert.equal(isExtractable({ ...doc, size_bytes: 40 * 1024 * 1024 }), false);
  });
});
