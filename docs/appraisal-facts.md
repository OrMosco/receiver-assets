# Appraisal facts (migration 019)

Status: all 3 steps built (8/11/2026). Migration 019 is written and tested, not applied to the hosted database. The extraction script has not run against a real document yet: it needs `ANTHROPIC_API_KEY`.

Decisions of 8/11/2026: publication is fully automatic. No person approves appraisal facts and no second model verifies them. One model (Claude Opus 5.5) extracts, the output is validated against the schema, and what passes goes live.

## Why

Appraisals (שומות מקרקעין) and tender documents hold most of what a buyer needs that the listing row does not: occupancy, floor, registered and gross area, attachments (parking, storage), building condition, finishes, and legal checks (mortgages, registry notes, building violations, completion certificate). Every appraisal names a different set of these, so a column per fact does not scale, and a free-form blob cannot be filtered or validated.

## Model

One table, `property_appraisal_facts`, with one row per extracted document and extractor version. Three kinds of fields:

1. **Typed columns** for facts that recur in almost every appraisal, or that the site needs to filter, sort, or alert on. All nullable. Null means the document did not say, and the page shows "לא צוין".
   - `appraisal_date`, `appraised_value`
   - `occupancy` (`vacant`, `occupied`, `partial`)
   - `floor`, `building_floors`, `building_units`, `rooms`, `registered_area_sqm`, `gross_area_sqm`
   - `aspects` (`north`/`south`/`east`/`west`), `building_position` (`front`/`rear`/`side`), `finish_level`
   - `parking_spaces`, `parking_area_sqm`, `storage_area_sqm`
   - `year_built`, `tama38_year`, `has_elevator`
   - `has_mortgage`, `has_registry_notes`, `has_building_violations`, `completion_certificate_year`
2. **`checks`** (jsonb array): `{ group?, label, status: "yes" | "no" | "unknown", page? }`. Finishes and features. A new item needs no migration.
3. **`extras`** (jsonb array): `{ group?, label, value, page? }`. Anything specific to one document, such as an easement, the share in common property, or a plan in preparation.

`field_sources` maps a typed column to its page in the source document (`{"floor": 6}`), so the site can say "לפי השמאות, עמ׳ 6".

The database checks the jsonb shapes (`appraisal_checks_ok`, `appraisal_extras_ok`, `appraisal_field_sources_ok`), and `web/src/lib/appraisal.ts` mirrors the same rules in TypeScript. That parser is used to read the public view and, in step 2, to validate extractor output before it is written.

**Rule for a new fact:** it goes into `checks` or `extras` first. It becomes a typed column only when the site needs to filter, sort, or alert on it.

Operational protocol for the bots: [document-processing-protocol.md](document-processing-protocol.md).

## Automatic publication

1. **Extract.** `npm run extract-appraisals` (in `web/`) sends each `appraisal` or `tender` document (PDF or image, up to 32 MB) to Claude Opus 5.5 as-is, with no OCR step: the model reads every page as text and as an image, so it sees the ☒ option marks, tables, and plans. The response is constrained to `APPRAISAL_OUTPUT_SCHEMA` (structured outputs), with a page number for every value. Server-side fallback (`fallbacks: "default"`) re-runs a request a safety classifier declines.
2. **Validate.** `toFactsInsert` runs the output through `parseAppraisalFacts`, the same rules the site reads with. A value that breaks a rule becomes null, and the page shows it as "לא צוין": a missing value is better than a wrong one. The script logs how many values were dropped.
3. **Publish.** The script inserts a `pending` row as `service_role` and calls `publish_property_appraisal_facts(id)`, which publishes it and supersedes the property's previous row in one step.

The database still guards the shape, so a bug in the script cannot publish a malformed row:

- The jsonb checks and typed constraints reject bad values on insert.
- `service_role` cannot write `status` or the decision columns directly, and cannot edit a published row.
- Only a `pending` row can be published. Every write goes to `audit_log`.

`approve_property_appraisal_facts` and `reject_property_appraisal_facts` stay as an override for the database owner (for example, to pull a bad row off the site). There is no admin screen.

### Running it

```bash
cd web
npm run extract-appraisals -- --dry-run --limit 1     # call the model, print the row, write nothing
npm run extract-appraisals                            # every document not yet extracted at EXTRACTOR_VERSION
npm run extract-appraisals -- --document-id <uuid>
```

Needs `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`), `SUPABASE_SERVICE_ROLE_KEY`, and `ANTHROPIC_API_KEY`, server-side only. A document is extracted once per `EXTRACTOR_VERSION`; bump it in `web/src/lib/appraisal-extraction.ts` after changing the prompt or schema to extract everything again (`--force` re-runs one version). Rough cost: 13 pages is about 25-40 thousand input tokens, around $0.25 per appraisal on Opus 5.5.

## Steps

1. **Table and schema** (done): migration 019, schema tests in `test/schema.test.ts`, the parser and Hebrew labels in `web/src/lib/appraisal.ts` with tests, and `getAppraisalFacts` in the Supabase and mock repositories.
2. **Extraction** (done): `web/src/lib/appraisal-extraction.ts` (schema, prompt, conversion, with tests) and `web/scripts/extract-appraisal-facts.ts`. Not yet run on a real document. Next: call it after `ingestEmailAttachments` stores an appraisal, so new documents are extracted without a manual run.
3. **Property page** (done): `/properties/[id]` follows the design canvas: a property sheet (headline stats, apartment, building, finishes), legal checks with occupancy, the auction timeline, document chips, prices and market cards, other details, location, and a side panel with the minimum and recommended prices, the auction date, "הגש הצעה" / "הרשם לסיור בנכס", and the receiver. Rule (8/11/2026): a value we do not have is not shown, and a section with nothing in it is hidden; when a source such as the appraisal provides the data, it appears. The viewing time has no source yet, so it does not appear. Components: `web/src/components/appraisal-facts.tsx`, `web/src/components/property-detail-cards.tsx`, helpers in `web/src/lib/property-detail.ts`. The mock data source has facts for the first fixture listing (`NEXT_PUBLIC_USE_MOCKS=1`).

## Not in scope

- View and save counts. Saves live only in the browser (`localStorage` key `receiver-favorites`), so the server cannot count them until favorites are stored per user. Views need a daily counter table and bot filtering. The design shows only "פורסם לפני X ימים", which comes from `scanned_at`.
- Comparable transactions (עסקאות להשוואה) and area price averages. They come from a separate source and are not part of this table.
