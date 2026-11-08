# Appraisal facts (migration 019)

Status: step 1 of 3 built (8/11/2026). Migration 019 is written and tested, not applied to the hosted database.

Decision of 8/11/2026: publication is fully automatic. No person approves appraisal facts. A second model verifies what the first one extracted, and what passes goes live.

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

## Automatic publication

1. **Extract.** The extractor model reads the document and the pipeline inserts a `pending` row as `service_role` (`extractor` = the model id, `extractor_version` = the prompt version).
2. **Verify.** A different model (the verifier) gets the same document and the extracted row. For every field it checks the cited page and answers whether the document says the same thing. It returns a report: `{ "result": "pass" | "fail", "checked": [...], "disagreements": [{ "field", "extracted", "document", "page" }] }`.
3. **Decide.**
   - All fields agree: `auto_approve_property_appraisal_facts(id, verifier, verifier_version, report)`. The row goes live and supersedes the property's previous row.
   - Some fields disagree: the pipeline sets those fields to null in a new extraction (a new `extractor_version`), so the page shows them as "לא צוין", and verifies again. A wrong value is worse than a missing one.
   - The occupancy or a legal flag disagrees, or the second attempt fails: `auto_reject_property_appraisal_facts(...)` with the report. Nothing from that extraction goes live, and the previous approved row, if any, stays.

The database enforces the guard rails, so a bug in the pipeline cannot publish unverified data:

- `service_role` cannot set `status`, the decision columns, or the verifier columns directly. It goes through the two functions.
- Automatic approval requires a report with `result = "pass"`, and a verifier different from the extractor.
- Only `pending` rows can be decided automatically. Every write goes to `audit_log`, with the full report.

`approve_property_appraisal_facts` and `reject_property_appraisal_facts` stay as an override for the database owner (for example, to pull a bad row off the site). They are not part of the normal flow, and there is no admin screen.

`anon` reads only `property_appraisal_facts_public`: the approved row of an active, unarchived listing, without the source document id, extractor, or decision columns. The site reads it through `Repository.getAppraisalFacts`.

## Steps

1. **Table and schema** (done): migration 019 with automatic approval, schema tests in `test/schema.test.ts`, the parser and Hebrew labels in `web/src/lib/appraisal.ts` with tests, and `getAppraisalFacts` in the Supabase and mock repositories.
2. **Extraction and verification pipeline**: for each `property_documents` row with `doc_type` `appraisal` or `tender`, extract with one model, validate with the parser, insert `pending`, verify with a second model, and decide as above. Runs after a document is ingested, and again when the prompt version changes.
3. **Property page**: read `getAppraisalFacts` on `/properties/[id]` and render the legal card (with occupancy), the apartment and building pills, and the finishes list, as in the design canvas. Each section is hidden when it has no data.

## Not in scope

- View and save counts. Saves live only in the browser (`localStorage` key `receiver-favorites`), so the server cannot count them until favorites are stored per user. Views need a daily counter table and bot filtering. The design shows only "פורסם לפני X ימים", which comes from `scanned_at`.
- Comparable transactions (עסקאות להשוואה) and area price averages. They come from a separate source and are not part of this table.
