# Appraisal facts (migration 019)

Status: step 1 of 4 built (8/11/2026). Migration 019 is written and tested, not applied to the hosted database.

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

## Approval

The same rule as photos (017). A script (`service_role` or the database owner) inserts `pending` rows and may edit them while they are pending. Only an admin (JWT user in `admin_users`) or the database owner can call `approve_property_appraisal_facts(id)` or `reject_property_appraisal_facts(id, reason)`. Approving a row supersedes the property's previously approved row, so there is at most one approved row per property. Every write goes to `audit_log`.

`anon` reads only `property_appraisal_facts_public`: the approved row of an active, unarchived listing, without the source document id, extractor, or decision columns. The site reads it through `Repository.getAppraisalFacts`.

## Steps

1. **Table and schema** (done): migration 019, schema tests in `test/schema.test.ts`, the parser and Hebrew labels in `web/src/lib/appraisal.ts` with tests, and `getAppraisalFacts` in the Supabase and mock repositories.
2. **Extraction**: read `property_documents.extracted_text` for `doc_type` `appraisal` or `tender`, ask a model for the fields above with page numbers, validate with the parser, and insert a `pending` row. Bobo can fill rows by hand (`extractor = 'bobo-manual'`) until then.
3. **Admin review**: a screen in `admin/` that shows a pending row beside the source document, with approve and reject.
4. **Property page**: read `getAppraisalFacts` on `/properties/[id]` and render the occupancy badge, the legal card, the apartment and building pills, and the finishes list, as in the design canvas. Each section is hidden when it has no data.

## Not in scope

- View and save counts. Saves live only in the browser (`localStorage` key `receiver-favorites`), so the server cannot count them until favorites are stored per user. Views need a daily counter table and bot filtering. The design shows only "פורסם לפני X ימים", which comes from `scanned_at`.
- Comparable transactions (עסקאות להשוואה) and area price averages. They come from a separate source and are not part of this table.
