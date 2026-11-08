/**
 * Appraisal extraction (step 2 of docs/appraisal-facts.md).
 *
 * One model reads an appraisal or tender document and returns the facts as
 * JSON constrained by APPRAISAL_OUTPUT_SCHEMA (structured outputs). The output
 * then goes through `parseAppraisalFacts`, the same rules the site reads with,
 * and the database checks it again on insert. A value that fails a rule becomes
 * null, which the page shows as "not stated": a missing value is better than a
 * wrong one. There is no second model and no human review (decision of 8/11/2026).
 *
 * This file has no SDK or Supabase import, so it can be tested on its own.
 * The script that calls the API is web/scripts/extract-appraisal-facts.ts.
 */

import {
  aspects,
  buildingPositions,
  checkStatuses,
  finishLevels,
  occupancies,
  parseAppraisalFacts,
  type AppraisalFacts,
} from "@/lib/appraisal";

export const EXTRACTOR_MODEL = "claude-opus-5-5";
/** Bump when the prompt or schema changes; documents are extracted again for a new version. */
export const EXTRACTOR_VERSION = "appraisal-v1";

/** Typed columns of property_appraisal_facts that the model may cite a page for. */
export const SOURCED_FIELDS = [
  "appraisal_date",
  "appraised_value",
  "occupancy",
  "floor",
  "building_floors",
  "building_units",
  "rooms",
  "registered_area_sqm",
  "gross_area_sqm",
  "aspects",
  "building_position",
  "finish_level",
  "parking_spaces",
  "parking_area_sqm",
  "storage_area_sqm",
  "year_built",
  "tama38_year",
  "has_elevator",
  "has_mortgage",
  "has_registry_notes",
  "has_building_violations",
  "completion_certificate_year",
] as const;

export const CHECK_GROUPS = ["finish", "features", "building", "other"] as const;
export const EXTRA_GROUPS = ["legal", "planning", "building", "apartment", "other"] as const;

/** Documents the model can read. PDF pages and images go in as-is, no OCR step. */
export const EXTRACTABLE_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
/** Request size limit for a document sent inline. */
export const MAX_DOCUMENT_BYTES = 32 * 1024 * 1024;

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: "null" }] });
const nullableEnum = (values: readonly string[]) => nullable({ type: "string", enum: [...values] });

/**
 * Structured-output schema. Every property is required and nullable where the
 * document may be silent, so the model never omits a key and never has to guess.
 */
export const APPRAISAL_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [...SOURCED_FIELDS, "checks", "extras", "field_pages"],
  properties: {
    appraisal_date: nullable({ type: "string", description: "Date of the appraisal, YYYY-MM-DD." }),
    appraised_value: nullable({ type: "number", description: "Market value in shekels, if the document states one." }),
    occupancy: nullableEnum(occupancies),
    floor: nullable({ type: "integer", description: "Floor of the unit. Ground floor is 0." }),
    building_floors: nullable({ type: "integer" }),
    building_units: nullable({ type: "integer" }),
    rooms: nullable({ type: "number", description: "Rooms, in halves (3.5)." }),
    registered_area_sqm: nullable({ type: "number" }),
    gross_area_sqm: nullable({ type: "number" }),
    aspects: nullable({ type: "array", items: { type: "string", enum: [...aspects] } }),
    building_position: nullableEnum(buildingPositions),
    finish_level: nullableEnum(finishLevels),
    parking_spaces: nullable({ type: "integer" }),
    parking_area_sqm: nullable({ type: "number" }),
    storage_area_sqm: nullable({ type: "number" }),
    year_built: nullable({ type: "integer" }),
    tama38_year: nullable({ type: "integer" }),
    has_elevator: nullable({ type: "boolean" }),
    has_mortgage: nullable({ type: "boolean" }),
    has_registry_notes: nullable({ type: "boolean" }),
    has_building_violations: nullable({ type: "boolean" }),
    completion_certificate_year: nullable({ type: "integer" }),
    checks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["group", "label", "status", "page"],
        properties: {
          group: { type: "string", enum: [...CHECK_GROUPS] },
          label: { type: "string", description: "Short Hebrew label, as on the site: ריצוף גרניט פורצלן." },
          status: { type: "string", enum: [...checkStatuses] },
          page: nullable({ type: "integer" }),
        },
      },
    },
    extras: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["group", "label", "value", "page"],
        properties: {
          group: { type: "string", enum: [...EXTRA_GROUPS] },
          label: { type: "string", description: "Short Hebrew label: חלק ברכוש המשותף." },
          value: { type: "string", description: "Short Hebrew value: 24/440." },
          page: nullable({ type: "integer" }),
        },
      },
    },
    field_pages: {
      type: "array",
      description: "The PDF page each non-null typed field above was read from.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["field", "page"],
        properties: {
          field: { type: "string", enum: [...SOURCED_FIELDS] },
          page: { type: "integer" },
        },
      },
    },
  },
} as const;

export const EXTRACTION_SYSTEM_PROMPT = `You extract facts from Israeli real-estate documents (שומת מקרקעין, appraisals, and receivership tender documents) for a listings site. The facts are published automatically with no human review, so accuracy matters more than coverage.

Rules:
- Report only what the document states. When a field is not stated, or you are not sure, return null. Never infer a value from photos, typical buildings, or other fields.
- Page numbers are the 1-based page index in the PDF you were given (an image is page 1).
- In option rows, ☒ or ✓ marks the chosen option and ☐ an option that was not chosen.
- occupancy: "vacant" for לא מאוכלס / פנוי, "occupied" for מאוכלס, "partial" for מאוכלס חלקית. This field decides whether a buyer faces an eviction, so return null unless the document says it explicitly.
- floor: the unit's floor as a number. ראשונה = 1, קרקע = 0. building_floors and building_units describe the whole building.
- registered_area_sqm is the registered area (שטח רשום); gross_area_sqm is the gross or built area (שטח ברוטו / בנוי). Do not put the plot area (שטח חלקה) or the arnona area in either.
- aspects (כיווני אוויר): north, south, east, west. building_position: front (חזית), rear (עורף), side.
- finish_level: renovated (משופצת), standard, needs_renovation, shell.
- parking_spaces, parking_area_sqm, storage_area_sqm: attachments registered to the unit (הצמדות).
- tama38_year: the year the building went through תמ"א 38, if stated.
- Legal flags come from the registry extract section: has_mortgage (משכנתאות), has_registry_notes (הערות רשם), has_building_violations (חריגות בנייה). "-" or "אין" next to the heading means false. completion_certificate_year is the year of תעודת גמר.
- checks: finishes and features of the unit, each with status yes, no, or unknown. Group "finish" for flooring, kitchen, countertop, windows, doors, and air conditioning; "features" for ממ"ד, storage, parking, balcony, garden, roof, and basement; "building" for the elevator and cladding. In a row of alternative options (flooring: terrazzo / ceramic / porcelain granite) list only the chosen option as yes. Use no only for a feature the document marks as absent.
- extras: other facts a buyer would want that have no typed field, such as the share in common property, easements, planning status or plans in preparation, and permit history. Keep labels and values short and in Hebrew.
- Do not include personal names of owners or occupants anywhere in the output.
- field_pages: one entry for every typed field you filled in.`;

export const EXTRACTION_USER_PROMPT =
  "Extract the facts from this document according to the schema. Return null for anything the document does not state.";

export type ExtractableDocument = {
  id: string;
  property_id: string;
  doc_type: string;
  mime_type: string;
  size_bytes: number;
};

export function isExtractable(doc: ExtractableDocument): boolean {
  return (
    (doc.doc_type === "appraisal" || doc.doc_type === "tender") &&
    (EXTRACTABLE_MIME_TYPES as readonly string[]).includes(doc.mime_type) &&
    doc.size_bytes > 0 &&
    doc.size_bytes <= MAX_DOCUMENT_BYTES
  );
}

/** Columns written to property_appraisal_facts for one extraction. */
export type AppraisalFactsInsert = Omit<AppraisalFacts, "approved_at"> & {
  source_document_id: string;
  extractor: string;
  extractor_version: string;
};

export type ConversionResult =
  | { ok: true; row: AppraisalFactsInsert; dropped: { checks: number; extras: number; fields: number } }
  | { ok: false; reason: string };

function countNonNull(value: Record<string, unknown>, keys: readonly string[]): number {
  return keys.filter((key) => value[key] !== null && value[key] !== undefined).length;
}

/**
 * Model output (already JSON-parsed) to an insert row. Values that break a rule
 * are dropped to null, and the counts are returned so the script can log them.
 */
export function toFactsInsert(output: unknown, propertyId: string, documentId: string): ConversionResult {
  if (typeof output !== "object" || output === null || Array.isArray(output)) {
    return { ok: false, reason: "model output is not a JSON object" };
  }
  const raw = output as Record<string, unknown>;
  const fieldPages: Record<string, number> = {};
  if (Array.isArray(raw.field_pages)) {
    for (const entry of raw.field_pages) {
      if (typeof entry !== "object" || entry === null) continue;
      const { field, page } = entry as { field?: unknown; page?: unknown };
      if (typeof field === "string" && (SOURCED_FIELDS as readonly string[]).includes(field) && typeof page === "number") {
        fieldPages[field] = page;
      }
    }
  }

  const facts = parseAppraisalFacts({ ...raw, property_id: propertyId, field_sources: fieldPages, approved_at: null });
  if (!facts) return { ok: false, reason: "model output could not be parsed" };

  // A page is kept only for a field that survived validation.
  const sources: Record<string, number> = {};
  for (const [field, page] of Object.entries(facts.field_sources)) {
    if ((facts as Record<string, unknown>)[field] !== null) sources[field] = page;
  }

  const rawChecks = Array.isArray(raw.checks) ? raw.checks.length : 0;
  const rawExtras = Array.isArray(raw.extras) ? raw.extras.length : 0;
  const rest: Partial<AppraisalFacts> = { ...facts };
  delete rest.approved_at;
  return {
    ok: true,
    row: {
      ...(rest as Omit<AppraisalFacts, "approved_at">),
      field_sources: sources,
      source_document_id: documentId,
      extractor: EXTRACTOR_MODEL,
      extractor_version: EXTRACTOR_VERSION,
    },
    dropped: {
      checks: rawChecks - facts.checks.length,
      extras: rawExtras - facts.extras.length,
      fields: countNonNull(raw, SOURCED_FIELDS) - countNonNull(facts as Record<string, unknown>, SOURCED_FIELDS),
    },
  };
}
