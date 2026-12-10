# receiver-assets

אתר נכסים בכינוס (כונס נכסים): מסד הנתונים ב-Supabase Postgres, האתר הציבורי ב-`web/`, אפליקציית האדמין ב-`admin/`, ותסריטים לגיאוקוד ולמסמכים. הסורק (Collec) ותסריט חילוץ המודעות עדיין מחוץ לריפו.

A site that lists properties sold by court receivers. This repository holds the Supabase Postgres schema and migrations, the public Next.js website (`web/`), the internal admin app (`admin/`), and data scripts (geocoding, document ingest, appraisal extraction). Listings are collected outside this repository by the Collec bot.

What is in the repository and what runs in production: [docs/repo-status.md](docs/repo-status.md). Check which migrations a database has applied with `npm run migrate:status` (read-only).

## Setup

Requires Node.js 20+.

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Open **Project Settings → Database → Connection string** and choose **URI**.
3. Copy `.env.example` to `.env` and paste that URI into `DATABASE_URL`.

Use the **direct** connection or the **session pooler**. Both listen on port **5432**:

| Connection | Host | Use for |
| --- | --- | --- |
| Direct | `db.<project-ref>.supabase.co` | Migrations, seed, archive, tests. Needs IPv6, or the IPv4 add-on. |
| Session pooler | `aws-0-<region>.pooler.supabase.com` port **5432** | The same commands, over IPv4. User is `postgres.<project-ref>`. |
| Transaction pooler | same pooler host, port **6543** | Short application queries only. `npm run migrate` and `npm test` reject this port. |

Supabase requires SSL. Keep `?sslmode=require` on the URI. That encrypts the session. If the database password contains `@`, `:`, `/`, `?`, or `#`, percent-encode it before pasting.

```bash
cp .env.example .env   # then paste the Supabase URI
npm install
npm run migrate        # apply migrations, including demo-data cleanup. Does not seed.
```

Demo rows are not part of migrate. To load them into a development database only:

```bash
ALLOW_DEV_SEED=1 npm run seed
```

| Command | What it does |
| --- | --- |
| `npm run setup` | Apply migrations. Same as `npm run migrate`. Does not load demo data. |
| `npm run migrate` | Apply SQL files in `migrations/` |
| `npm run migrate:status` | Read-only: list each migration as applied, pending, modified, or unknown on `DATABASE_URL`. Exit code 1 when one is modified or unknown |
| `npm run seed` | Load `db/dev/seed.sql` when `ALLOW_DEV_SEED=1`. Refuses `NODE_ENV=production`. |
| `npm run archive` | Archive closed properties |
| `npm run alerts:outbox` | Build the confirmation and alert emails that are due, for Shalom to send (migration 022). `--dry-run` writes nothing; `--out <file>` saves them |
| `npm run alerts:mark` | Record sent (`--sent <alert ids>`) or failed (`--failed <alert ids> --error "…"`) alert emails, or a sent follow email (`--follow <user_id>:<up_to_update_id>`) |
| `npm run geocode` | Fill `lat`/`lng` from free sources: the block and parcel centroid, or the parcel found from the address. Does not overwrite `geo_source = manual` |
| `npm run test:unit` | Tests that need no database: geocoder (mocked HTTP), migration status, seed guard, connection |
| `npm test` | Reset schema `public` on `TEST_DATABASE_URL`, migrate, and run the checks |

The Supabase database is already named `postgres`. These commands do not create a database.

## Frontend

The website uses the anon key. Create the client with these public variables (Project Settings → API):

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
```

The service role key bypasses these policies. Keep it on the server in `SUPABASE_SERVICE_ROLE_KEY`. Do not put it in a `NEXT_PUBLIC_` variable. The browser never receives it. Signed document URLs are minted by a server route.

With the anon key the site can:

- Read `areas`.
- Read `properties` and `properties_with_days_left` only when `status` is `active` and the row is not archived. That includes `image_url`, `image_source`, `image_is_illustrative`, `image_captured_at`, `days_left`, `days_to_auction`, `gush`, `helka`, `sub_helka`, `rooms`, `lat`, and `lng`. It does not include `reviewed_at`, `reviewed_by`, `legacy_unreviewed`, `geo_source`, `geo_precision`, `geocoded_at`, `parcel_source`, or the lawyer-outreach columns (`outreach_status`, `outreach_sent_at`, `outreach_replied_at`, `outreach_reply_has_documents`, `outreach_reply_summary`, `outreach_reply_count`, `not_receivership`), and anon cannot select those columns on `properties`. The view runs as the caller, so the same filter applies. When `image_is_illustrative` is true, the UI must say the photo is of the area, not of the property. Anon has `SELECT` only on `properties_with_days_left` and on `receivers_public`. `authenticated` may `SELECT` the property view, but it has no row policy on `properties`, so that read returns no rows. Table policies are unchanged.
- Read a receiver's `id`, `name`, and `law_firm` from `receivers_public` (or those columns on `receivers`). Email and phone on the receiver directory are not granted. The public contact for a listing is `properties.lawyer_email` and `properties.lawyer_phone`. Anon can read the phone the same way it can read the email.
- Call `subscribe_to_alerts`, `confirm_subscription`, and `unsubscribe_alerts` for alert signup (migration 020). Since 020 anon has no grant on `subscribers` or `subscriber_preferences`.
- Call `track_site_event` for analytics (migration 021). Anon cannot read `site_events`.

Anon cannot:

- Read, insert, update, or delete subscribers, preferences, alerts, `site_events`, `schema_migrations`, or `property_outreach_log`.
- Select the lawyer-outreach columns on `properties`.
- Insert, update, or delete properties, areas, or receivers.
- See listings that are still `new`, `pending_approval`, `closed`, `not_relevant`, or archived.
- Read `property_documents`, including email fields, `extracted_text`, `sha256`, `approved_by`, and `storage_path`. Anon can `SELECT` `property_documents_public` only. That view already limits rows to approved documents on an active, unarchived listing, and it omits those columns. The file itself is not in the view.

`authenticated` (a logged-in Supabase user) has no policies on these tables. Browsing and signup use the anon key. Server jobs that must see every row, including uploading photographs, use the service role.

### Property images

On Supabase, migration `007_property_images` creates a public Storage bucket named `property-images` when `storage.buckets` is available and the migration role can write it. Anyone can read objects in that bucket. Only `service_role` can upload, replace, or delete them. There is no anon write policy.

If Storage is missing, or the role cannot change it, the migration still adds the columns and leaves a notice. In that case create the bucket in the dashboard with the same name, mark it public, add a select policy for `anon`, and do not add a write policy for `anon`.

Uploads are real photographs only. Do not generate images with AI, and do not add an AI value to `image_source`.

### Property documents

Migration `012_property_documents.sql` runs after `010_admin_review.sql` and `011_seed_cleanup.sql`. `npm run migrate` applies files in filename order, each in its own transaction, and records a checksum. Do not edit `012` after it has been applied. Do not run it before 010 and 011: it uses `audit_log`, `request_user_id()`, and `is_admin()` from 010.

```bash
npm run migrate
```

That applies only migrations that are not already in `schema_migrations`. On a database that already has 010 and 011, the next run applies `012_property_documents.sql` and nothing else. Use the direct connection or the session pooler (port 5432). The transaction pooler (port 6543) is rejected.

The migration creates a private Storage bucket `property-documents` (`public = false`) when `storage.buckets` exists and the migration role can write it. Object names are `properties/<property_id>/<file>`. There is no anon policy. `service_role` can read and write those names. `authenticated` can read and write them only when `is_admin()` is true. 010 does not create a Postgres role named `admin`. If Storage is missing, the table still commits and the migration leaves a notice. In that case create a private bucket with the same name in the dashboard, do not mark it public, and do not add an anon policy.

`property_documents` stores the metadata. New rows have `approved_for_publish = false`. `sha256` is unique per property. `anon` has no grant on the table. `property_documents_public` is the only anon read: safe columns, and only approved rows whose listing is `active` and not archived. The view is `security_barrier` and `security_invoker = false`, because anon cannot select the base table. Writes are `service_role`, and `authenticated` only when `is_admin()`.

An insert or update writes `audit_log` with `table_name = 'property_documents'` through a security-definer trigger. `service_role` still cannot insert into `audit_log` directly. The trigger stores a length and a presence flag instead of `extracted_text`. `property_change_proposals` is not used; its reasons belong to property upserts.

Public bytes are not served from the bucket. `GET /api/property-documents/<id>` on the website checks `property_document_publishable_path` with the service role and returns a signed URL that expires in 10 minutes, or 404. The route is server-only.

Manual ingest from the web app, for a PDF or xlsx on disk:

```bash
cd web
npm run ingest-documents -- --property-id <uuid> --file ./deed.pdf
```

Set `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`) in the environment. The outreach email agent should call `ingestEmailAttachments` instead of the shell. See the comment at the top of `web/src/lib/server/property-documents.ts`.

`db/property_documents_rls_review.md` is the RLS review. `db/verify_012_property_documents.sql` checks the same rules and rolls back. It is not part of `npm test`. Run it as the migration owner after 012 is applied:

```bash
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f db/verify_012_property_documents.sql
```

Migrations are plain SQL, applied in filename order inside a transaction, and recorded in `schema_migrations` with a checksum. Do not edit a file after it has been applied. There is no `013`: the number was reserved for admin RPCs in the 19/10 plan and never used, and numbers are not reused. The migrate runner does not apply down migrations. `010_admin_review.sql` and `012_property_documents.sql` keep a commented rollback at the bottom of the file for a manual revert.

## Schema

```mermaid
erDiagram
  receivers ||--o{ properties : "optional receiver_id"
  areas ||--o{ properties : "optional area_id"
  areas ||--o{ subscriber_preferences : "optional area_id"
  subscribers ||--o{ subscriber_preferences : has
  subscribers ||--o{ alerts : receives
  properties ||--o{ alerts : raises
  properties ||--o{ property_outreach_log : "internal outreach"
```

### Receivers

Lawyers who run the sale: `name`, `law_firm`, `email` (unique), optional `phone`.

### Areas

A normalized city / neighborhood list. `neighborhood` NULL means the whole city. One city-wide row and one row per neighborhood, compared case-insensitively.

### Properties

Court-receiver listings. Required: `law_firm`, `address`, `city`, `property_type` (`apartment`, `house`, `plot`, `commercial`, `other`), and a lawyer contact. `lawyer_email` and `lawyer_phone` are each optional, and at least one must be present. A clipping that prints only a phone is a valid listing. When an email is present it still has to look like an email. A phone, when present, is digits with an optional leading `+`, spaces, hyphens, and parentheses (7–15 digits, at most 24 characters). The trigger stores both fields trimmed, and stores a blank as null. The phone is kept as published. Dedup and alerts do not use it, so there is no separate digits-only column.

Optional: `name`, `normalized_address`, `area_id`, `size_sqm`, `min_price`, `auction_at`, `market_comparison`, `avg_price_per_sqm`, `recommended_bid`, `receiver_id`, `document_url` (the lawyer's document), a photograph (`image_url`, `image_source`, `image_captured_at`, `image_is_illustrative`), land-registry numbers, and `rooms`.

`gush` (גוש, block), `helka` (חלקה, parcel), and `sub_helka` (תת-חלקה, sub-parcel) are optional positive integers. `rooms` is optional, greater than 0 and at most 50, stored as `numeric(3,1)` so a half such as 3.5 fits. Migration `009_parcel_rooms_and_grants` fills a null `rooms` from a name that matches `(\d+(\.\d)?) חדרים` when that count is inside the same range. A later run does not overwrite a room count that is already set.

There is no publication-source column (which newspaper the listing was scanned from) and no advertisement creative. Photographs are real pictures only. **AI-generated images are not allowed**, and `image_source` must not gain a generated or AI value. The allowed sources are `street_view`, `aerial`, `area_photo`, and `uploaded`.

`image_is_illustrative` defaults to false. Set it true when the picture shows the surrounding area rather than the property itself. The UI must label those images as illustrative.

`image_captured_at` is the calendar date the photo was taken, for example the Street View capture date.

`lat` and `lng` are one WGS84 point for the property. There is no parcel polygon. `geo_source` is `parcel` (a Survey of Israel centroid), `address` (found from the address: the centroid of the parcel under the OpenStreetMap house point, or that point; before migration 018, Mapbox), or `manual`. `geo_precision` is `parcel`, `street`, or `city`. `geocoded_at` is when that attempt finished. A finished attempt with `lat` and `lng` still null is waiting for a manual pin. The geocoder never overwrites `geo_source = manual`. Those three bookkeeping columns are not on `properties_with_days_left`, and anon cannot select them. `npm run geocode` fills points for rows that have not been attempted, using `DATABASE_URL` (the table owner). New properties go through the same function, `geocodeIngestedProperty`, after insert. There is no `ingest_listing` RPC in this repository yet.

Geocoding uses no paid service and no token. Mapbox is used by the website for map tiles only.

1. The listing's `gush` and `helka`: the Survey of Israel parcel centroid (`open.govmap.gov.il`, ITM converted to WGS84).
2. Only an address, or a parcel that is not in the cadastre: OpenStreetMap Nominatim finds the house (place rank 28 or finer, inside the listing's city, at most one request per second with an identifying User-Agent as its [usage policy](https://operations.osmfoundation.org/policies/nominatim/) requires; `NOMINATIM_EMAIL` adds a contact address). The Survey of Israel then finds the parcel under that point. The point is that parcel's centroid, and empty `gush`/`helka` are filled from it with `parcel_source = 'address'`. A listing's own `gush`/`helka` is never replaced. If no parcel is under the point, the house point is used.
3. Nothing reliable found: no point. Nothing is written, and the row is tried again on every run. There is no manual-pin queue.

When documents later change `gush` or `helka`, a trigger clears `parcel_source`, and the next run moves the point to that parcel. Every provider answer, found or not found, is kept in `geocode_cache` (018), so a parcel, an address, or a point is requested once and a repeat run costs no requests. Errors are not cached. Delete a cache row to ask again. A dry run reads the cache and does not add to it. Address points come from OpenStreetMap (ODbL); the Mapbox map on the site already shows the "© OpenStreetMap" credit.

`status` is `new`, `pending_approval`, `active`, `closed`, or `not_relevant` (default `new`).

Application roles cannot make a listing `active` by inserting or updating it. `anon`, `authenticated`, `service_role`, and `authenticator` get SQLSTATE `42501` from `properties_guard_publication` unless the row was already `active`. The application path is `approve_property(uuid)`, which is `SECURITY DEFINER` and runs only when `is_admin()` is true. It stamps `reviewed_at` and `reviewed_by`, clears `legacy_unreviewed`, and refuses an archived row. The database owner — migrations, `npm run seed`, and the SQL editor — can still set `status` directly. That session is the break-glass path, and it does not count as a review.

Rows that were already `active` when migration `010_admin_review` ran stay `active`. The migration sets `legacy_unreviewed` on them and does not unpublish them. `reviewed_at` stays null until an admin approves them. A later `npm run seed` insert is not part of that backfill.

`scanned_at` defaults to `now()`. `expires_at` is a generated column: `scanned_at` plus 30 days, added in UTC so a daylight-saving change does not move the deadline. Changing `scanned_at` moves the expiry.

`properties_with_days_left` adds two clocks, both whole days from `now()` and negative after that instant:

- `days_left` counts down to `expires_at` (30 days after the scan). Since 024 nothing hides a listing when it reaches zero.
- `days_to_auction` counts down to `auction_at`. It is null when the listing has no auction time.

Neither is stored, because both depend on the clock. The view uses `security_invoker`, so row security on `properties` applies.

`created_at` / `updated_at` are set automatically. `updated_at` moves on every update.

### Soft archive, no deletes

`is_archived` and `archived_at` hide a listing without removing it. A `BEFORE DELETE` trigger rejects every `DELETE` with SQLSTATE `23001`. `DELETE` is also revoked from `PUBLIC`. Superusers can still `TRUNCATE` or disable the trigger; application code should not.

The listing's `law_firm`, `lawyer_email`, and `lawyer_phone` are stored on the property even when `receiver_id` is set, so the row keeps the contact details as published. `receivers_public` still does not expose the receiver directory's email or phone.

### Dedup

Before each insert or update, a trigger writes:

- `normalized_address` — lowercased, commas and periods removed, whitespace collapsed. An omitted value is derived from `address`.
- `dedup_key` — `normalized_address`, a pipe, and the auction calendar date in `Asia/Jerusalem`. If `auction_at` is null the date part is empty, so undated scans of the same address collapse to one row.

`dedup_key` is unique. The same sale scanned twice is one row; the same address on a different Jerusalem date is a new row (a later auction).

### Subscribers and preferences

`subscribers`: optional `name` (required before 020), `email` (unique, also case-insensitively since 020), optional `phone`, `preferred_channel` (`email`, `sms`, `whatsapp`), `signed_up_at`, `subscription_status` (`active`, `paused`, `cancelled`), and from 020 the confirmation, consent, and unsubscribe columns described under [Alert signups](#alert-signups-migration-020).

`subscriber_preferences`: many rows per subscriber. Each row needs an `area_id` and/or an `address`. `property_type`, `min_price`, and `max_price` are optional filters. A row with both area and address must match both.

### Alerts

`alerts`: `property_id`, `subscriber_id`, `channel`, `status` (`pending`, `sent`, `failed`), `sent_at`. Unique on `(property_id, subscriber_id)`.

When a property is inserted as `active`, or its status changes to `active`, and it is not archived, `create_alerts_for_property` inserts one pending alert per matching **active, confirmed** subscriber (`email_confirmed_at` set; migration 020). Approving a legacy row that is already `active` does not create a second alert. `channel` is a snapshot of `preferred_channel` at that moment. Activating the same property again does not create a second alert.

A preference matches when:

- **Area.** The property's `area_id` equals the preference, or the preference is city-wide (`neighborhood` is null) and that city equals the property's area city (or `properties.city` when `area_id` is null). A neighborhood preference does not match other neighborhoods in the city.
- **Address.** If set, `normalize_address(address)` equals the property's normalized address.
- **Type.** If set, it equals `property_type`.
- **Price.** If the property has `min_price`, it must sit inside the preference range (inclusive). A property with no price still matches, so a missing minimum bid does not hide the listing.

Subscribers added later are not backfilled automatically. Run `SELECT create_alerts_for_property('<id>');` for listings that are already active.

### Original ads (migration 015)

The original advertisement behind a listing is stored for internal review only. Nothing here is granted to `anon`.

- `source_documents`: one row per ad: `source_type` (`newspaper_photo`, `digital_newspaper`, `web`, `manual`, `lawyer_email`), publication name and date, page, and at least one of a file in the private `ad-sources` bucket, an external link, or the ad text. A file has `sha256`, `mime_type`, and `byte_size`, and `sha256` is unique.
- `property_sources`: links a listing to a document, with the text of that one ad when a page holds several. A listing can come from several documents.
- Rows are never deleted. A document is archived with a reason; a link is unlinked and kept.
- Admins read through row policies that call `is_admin()`. Writes go only through `register_source_document`, `update_source_document`, `archive_source_document`, `link_property_source`, and `unlink_property_source`, each `SECURITY DEFINER` and admin-only. `admin_search_properties` and `admin_source_links` let the admin app find listings in every status without a grant on `properties`. `service_role` can read and cannot write.
- Inserts and updates are written to `audit_log` with the admin's user id.
- The `ad-sources` bucket is private: admins can upload and read, nobody can update or delete, and object names must be `YYYY/MM/<sha256>.<ext>`.

The admin app that uses these is in [`admin/`](admin/README.md).

### Admin review

`admin_users` is the allowlist: `user_id` (a Supabase `auth.users` id), `email`, and `created_at`. On Supabase the id has a foreign key to `auth.users` with `ON DELETE CASCADE`. A database without the `auth` schema keeps the uuid column and skips the key, so tests can still migrate. `is_admin()` is `STABLE` and `SECURITY DEFINER`. It is true when `auth.uid()` — or, without that function, the JWT `sub` claim — is in the allowlist.

Insert the first admin as the database owner:

```sql
INSERT INTO admin_users (user_id, email)
VALUES ('<auth.users.id>', 'you@example.com');
```

`anon` has no grants on `admin_users`, `audit_log`, or `property_change_proposals`. `authenticated` can `SELECT` those tables only through policies that call `is_admin()`. `service_role` can `SELECT` and cannot insert, update, or delete them. Supabase grants new tables to `anon` and `authenticated` by default; migration 010 revokes that. Row security is enabled and is not forced, so the owner and a `SECURITY DEFINER` function owned by the owner can still write.

`audit_log` stores property inserts, field edits, and status changes: `table_name`, `row_id`, `action` (`insert`, `update`, `status_change`), `old`, `new`, `actor` (JWT user id, null for the owner and for `service_role`), and `at`. The legacy backfill is not audited. API roles cannot write this table. The audit trigger skips a write that changed nothing.

Once `reviewed_at` is set, a `service_role` update — the Collec upsert — does not change the published row and does not reset `status` to `new` or clear the review columns. Changed published fields are inserted into `property_change_proposals` with reason `reviewed_locked`, and the previous pending proposal for that property is marked `superseded`. The upsert still succeeds. Proposals are not applied by themselves. Lawyer-outreach columns from migration 014 are not published and are not pinned: `service_role` may update them on a reviewed listing, and a change that touches only those columns does not create a proposal. On a `legacy_unreviewed` row that has not been reviewed, `service_role` may still change listing content, but a change to `status`, `is_archived`, or `archived_at` is pinned and recorded with reason `legacy_status`. The daily archive job runs as the database owner, so it can still archive a closed legacy row.

Collec has to use `service_role`. A session whose `current_user` is the table owner does not take this path. `properties_with_days_left` lists columns explicitly and omits `reviewed_at`, `reviewed_by`, `legacy_unreviewed`, and the lawyer-outreach columns. Those columns are also revoked from `anon` and `authenticated` on `properties`, so the anon key cannot select them from the base table either. `property_change_proposals` is not granted to `anon`. `service_role` can still read the review columns.

`db/verify_010_admin_review.sql` checks these rules and rolls the transaction back. Run it as the migration owner on a database that already has 010 applied. It is not part of `npm test`.

### Lawyer outreach

Migration `014_outreach_tracking.sql` records contact with the listing's lawyer. Nothing in it is public.

`properties` gains `outreach_status` (`not_sent`, `sent`, `replied`, `no_reply`, `bounced`; default `not_sent`), `outreach_sent_at`, `outreach_replied_at`, `outreach_reply_has_documents` (default false), `outreach_reply_summary`, `outreach_reply_count` (default 0), and `not_receivership` (default false). `not_receivership` is true when the lawyer says the sale is an ordinary sale, not a court-receiver sale. These columns are not on `properties_with_days_left`. `anon` and `authenticated` have no `SELECT` on them. `service_role` can read and update them.

`property_outreach_log` is one row per message: `property_id` (on delete cascade), `direction` (`out` or `in`), `sent_at`, `counterpart_email`, `subject`, `has_attachments`, `attachment_count`, `notes`, and `created_at`. Row security is on and not forced. `anon` and `authenticated` have no grants and no policy. `service_role` can select, insert, update, and delete. The website does not query this table.

Inserting a log row updates the listing. `in` sets `outreach_status` to `replied`, sets `outreach_replied_at` from that row's `sent_at`, increments `outreach_reply_count`, and sets `outreach_reply_has_documents` when the message has an attachment or a positive attachment count. A later reply without files does not clear the flag. `out` sets `outreach_status` to `sent` and sets `outreach_sent_at`, unless the listing is already `replied` — then status and `outreach_sent_at` stay as they are. `no_reply`, `bounced`, `outreach_reply_summary`, and `not_receivership` are written by `service_role` directly, not by the log trigger. Updating or deleting a log row does not recompute the listing.

`properties_guard_publication` from 010 used to copy every stored column back from the old row when `service_role` updated a reviewed listing. That would have dropped these writes and stored them as a proposal. The guard still pins published columns. It leaves the outreach columns as written. `properties_audit` is unchanged: it does not block the update. It appends `audit_log`, which anon cannot read. On a reviewed listing, a pure outreach update also keeps the published `updated_at`.

Leave these columns out of a Collec upsert. A full-row update that assigns them will write them, including on a reviewed listing, and a default `not_sent` would wipe the tracking.

`db/verify_014_outreach_tracking.sql` checks the grants, the view, the trigger, and the reviewed-listing exception, then rolls back. It is not part of `npm test`. `test/schema.test.ts` covers the same rules when the suite runs against `TEST_DATABASE_URL`. Applied to the hosted database ([docs/repo-status.md](docs/repo-status.md)).

### Property photos (migration 017)

Photos come from law-firm replies: WhatsApp JPEGs attached directly, and photos inside appraisal or tender PDFs. Design: [docs/photo-extraction.md](docs/photo-extraction.md). For now Bobo extracts and classifies them by hand on a daily routine and writes the rows from a script as `service_role` or as the database owner (`classifier = 'bobo-manual'`). A vision model (Gemini on the AI Gateway free tier, picked by `PHOTO_VISION_MODEL`) may do the classification later. No model is wired up yet.

- `property_documents` also accepts JPEG, PNG, WebP, HEIC, and DOCX, and the doc types `photo` and `tender`. A raw image document cannot be `approved_for_publish`, because it keeps its EXIF and may show faces. The rest of 012 is unchanged.
- `property_document_photo_scans`: one row per document and `scanner_version`, so a rerun skips what was already scanned.
- `property_photo_candidates`: one row per extracted photo (`pending`, `approved`, `rejected`), with page, crop box, sha256, dhash, classification, quality, flags (faces, plates, and so on), and `blur_required`. Files live in the private bucket `property-photo-candidates` under `properties/<property_id>/<sha256>.jpg`. The source document must belong to the same property.
- `anon` has no access to either table. `authenticated` reads them only when `is_admin()`. `service_role` can insert and update, but cannot approve, publish, set the cover, or edit a decided row. It can reject `pending` rows as `auto_junk` or `duplicate`.
- `approve_property_photo(id)` and `reject_property_photo(id, reason)` run for an admin (JWT in `admin_users`) or the database owner (SQL editor or psql), because no admin user exists yet. `service_role` and `anon` cannot call them. A photo with `blur_required` is refused unless `p_allow_flagged => true`.
- After approval the script uploads a cleaned copy (EXIF removed) to the public `property-images` bucket at `public_path`, then calls `mark_property_photo_published(id)` (allowed for `service_role`; it checks the object exists). `set_property_cover_photo(id, url)` makes it the listing's `image_url`.
- `property_photos_public` is what the site reads: approved and published photos of an `active`, unarchived listing, with `id`, `property_id`, `public_path`, `classification`, `subject`, `width`, `height`, `is_cover`, `sort_order`, and `published_at`. No source document, page, hashes, flags, or decision details.

`db/verify_017_property_photos.sql` checks the grants, the view, the guard, and admin and owner approval, then rolls back. It is not part of `npm test`. Applied to the hosted database ([docs/repo-status.md](docs/repo-status.md)).

### Appraisal facts (migration 019)

Structured facts from an appraisal or tender document. Design: [docs/appraisal-facts.md](docs/appraisal-facts.md).

- `property_appraisal_facts`: one row per source document and `extractor_version`. Typed, nullable columns for recurring facts (occupancy, floor, areas, attachments, building, legal checks), plus `checks` and `extras` jsonb lists for everything else, and `field_sources` with the page of each typed value. The database validates the jsonb shapes. The source document must belong to the same property.
- Publication is automatic: no person approves and no second model verifies. `web` `npm run extract-appraisals` sends each appraisal or tender document to Claude Opus 5.5, validates the structured output, inserts a `pending` row as `service_role`, and calls `publish_property_appraisal_facts(id)`, which publishes it and supersedes the previous row. `service_role` cannot write the decision columns directly or edit a published row. Writes are audited. `approve_/reject_property_appraisal_facts` remain as an owner override.
- `property_appraisal_facts_public` is what the site reads: the approved row of an `active`, unarchived listing, without the source document, extractor, or decision columns.

`test/schema.test.ts` covers the grants, shape checks, guard, approval, and the view. Applied to the hosted database ([docs/repo-status.md](docs/repo-status.md)).

### Alert signups (migration 020)

Buyers pick cities and get an email when a listing there goes live. Build plan for sending: [docs/alerts-plan.md](docs/alerts-plan.md). No email is sent yet.

- `subscribe_to_alerts(p_email, p_area_ids, p_consent_version, p_name, p_property_type, p_min_price, p_max_price)` is the only signup path (anon). It lowercases the email, needs 1–30 known areas and a consent version, and raises SQLSTATE `22023` on bad input. It returns nothing, and answers the same for a new and a known address. A known address that is not confirmed and active gets its preferences replaced and must confirm again; a confirmed, active subscriber is not changed.
- `issue_subscriber_confirmation(subscriber_id)` (`service_role` only) returns a one-time 64-hex token valid for 7 days, or null when the subscriber is confirmed, cancelled, or got a token in the last 24 hours. Only `sha256` of the token is stored.
- `confirm_subscription(token)` (anon) sets `email_confirmed_at` and spends the token. `/alerts/confirm?token=…` calls it from a button, not on page load, because mail scanners open links.
- `unsubscribe_alerts(unsubscribe_token)` (anon) sets `subscription_status = 'cancelled'`. `/alerts/unsubscribe?token=…` calls it from a button. Signing up again needs a new confirmation.
- `consent_version` and `consented_at` record what the person agreed to. The text is `CONSENT_TEXT` in `web/src/lib/validate.ts`.
- Subscribers who signed up before 020 stay unconfirmed and get no alerts until they confirm.

### Alert frequency and outbox (migration 022)

- `subscribers.alert_frequency` is `immediate` (default), `daily`, or `weekly`, chosen in the signup form. `subscribe_to_alerts` takes it as `p_frequency`.
- `alert_outbox(now, limit)` returns one row per confirmed, active subscriber who is due: every pending alert on a listing that is still public, grouped into one email. Daily means at most one email per Israel calendar day; weekly, at most one in 6 days (`alert_email_due`). Read-only.
- `confirmation_outbox(now, limit)` returns unconfirmed subscribers from the last 30 days who may get a confirmation email now. Read-only; `issue_subscriber_confirmation` issues the token.
- `mark_alerts_sent(ids, sent_at)` marks alerts sent and sets `subscribers.last_alert_email_at`. `mark_alerts_failed(ids, error)` counts `attempts`; the third failure marks the alert `failed`.
- All four are `service_role` and owner only. Migration 023 revokes them, with `issue_subscriber_confirmation`, from `anon` and `authenticated` explicitly: Supabase grants every new function to those roles directly, and a revoke from `PUBLIC` alone does not remove that. For now Bobo runs `npm run alerts:outbox` and `npm run alerts:mark` and Shalom sends from the dedicated mailbox. The email text is in `src/alerts/render.ts`. Plan: [docs/alerts-plan.md](docs/alerts-plan.md).

### User accounts (migration 025)

Sign-in on the website with Google or an email code: [docs/user-accounts.md](docs/user-accounts.md), including the one-time Supabase and Google setup. `profiles` (the confirmed sign-in email and an optional name; no phone number is stored), `subscribers.user_id` with `my_alerts` / `save_my_alerts` / `stop_my_alerts` (an account's alerts are confirmed at once, and an anonymous signup with the same email is claimed), `user_favorites`, and `property_follows`. A trigger logs changes to `auction_at`, `min_price`, `status`, and `is_archived` on a public listing in `property_updates`; `follow_outbox` / `mark_follows_sent` are the bots' outbox for those emails. Every table is private to its owner by row policy, and `request_user_id()` is granted to `authenticated` for those policies. `request_user_email()` reads the caller's email from `auth.users` only when `email_confirmed_at` is set, so an unconfirmed signup cannot read, claim, or cancel a subscription by email; Supabase "Confirm email" must stay on.

### Site events (migration 021)

First-party analytics without personal data: [docs/analytics.md](docs/analytics.md). `site_events` holds listing views, clicks on the firm's email or phone, document opens, and signup events, with the path (no query string) and the referrer host only. No IP, user agent, or visitor id. `track_site_event(event, property_id, path, referrer_host)` is the only write (anon); it drops events about a listing that is not public. `site_event_daily` counts events per Israel-time day, event, listing, and law firm, for admins, `service_role`, and the owner. Page views come from Vercel Web Analytics in `web/`.

## Indexes

- `properties (auction_at)`
- `properties (status)`
- `properties (area_id)`
- `properties (expires_at) WHERE NOT is_archived` — used by the archive job until 024; the job now filters by `status`
- `properties (lawyer_email)`, `properties (lawyer_phone) WHERE lawyer_phone IS NOT NULL`, `properties (receiver_id)`
- `properties (gush, helka) WHERE gush IS NOT NULL AND helka IS NOT NULL`
- `properties` GiST on `point(lng, lat)` WHERE `lat` and `lng` are set — bounding box, one point, not a polygon
- `properties (id) WHERE legacy_unreviewed`
- `properties (outreach_status) WHERE outreach_status <> 'not_sent'`
- `property_outreach_log (property_id, created_at)`
- `property_documents (property_id)`, plus unique `(property_id, sha256)` and unique `storage_path`
- `audit_log (table_name, row_id, at)`, `audit_log (at)`
- `property_change_proposals (property_id, created_at)`, plus one pending proposal per property
- `subscriber_preferences (subscriber_id)`, `subscriber_preferences (area_id)`
- `alerts (status)`, plus the unique `(property_id, subscriber_id)` index

## Daily archive

`archive_expired_properties(timestamptz default now())` sets `is_archived` and `archived_at` on rows that are not yet archived and have `status = 'closed'`. It returns how many rows it archived. Rows already archived are left as they are, including their original `archived_at`.

Since migration `024_stop_expiry_archive.sql`, the job does not archive by `expires_at`. An active listing stays on the site until it is closed, even 30 days after it was scanned. A listing whose auction date has passed still shows, with the "date passed" badge. `not_relevant` listings are not archived by the job; anon cannot read them anyway. Migration 024 also restored the active listings that the old rule had archived. The function keeps its name so the pg_cron job does not change.

Schedule it once a day. Supabase includes **pg_cron**.

1. In the dashboard open **Database → Extensions** and enable **pg_cron**.
2. In the SQL editor, run `db/schedule_archive_pg_cron.sql`.

That registers `archive-expired-properties` at 03:15 UTC every day. The job runs inside the project database. Run the file with the direct connection or the SQL editor, not the transaction pooler. Running it again replaces the previous job of the same name.

`npm run archive` calls the same function over `DATABASE_URL` if you would rather trigger it from outside Supabase.

## Sample data

`db/dev/seed.sql` is development-only. `npm run migrate` and `npm run setup` do not load it. `ALLOW_DEV_SEED=1 npm run seed` inserts five areas (Tel Aviv and Florentin, Jerusalem, Haifa, Beer Sheva), two law firms, three subscribers, and four listings. The command refuses to run when `NODE_ENV=production`, even if the flag is set. Do not point it at a production database.

| Listing | Status | What happens |
| --- | --- | --- |
| Florentin apartment, auction 15 Nov 2026 | `active` | Alert for michal@example.com (Tel Aviv apartments up to 2,000,000) |
| Haifa house | `new` | No alert until it becomes active |
| Jerusalem shop | `pending_approval` | No alert |
| Beer Sheva plot | `closed` | Still visible until `npm run archive` |

Auction timestamps on the sample rows are fixed in 2026 so running the seed twice does not create new listings. `scanned_at` is `now()` on the first insert, so `expires_at` is 30 days from the first seed. Expiry no longer archives a listing (024).

### Removing demo data

Migration `010_admin_review.sql` runs first and adds the admin review gate. Migration `011_seed_cleanup.sql` then deletes the demo listings, their alerts, the demo subscribers and preferences, and the two demo receivers. It matches the fixed seed UUIDs from `db/dev/seed.sql` and a seed marker (an email ending in `.example`, a subscriber at `@example.com`, a document on `https://example.com/`, or one of the two demo law firms). A seed id whose contact was edited into a real listing is left in place, and a notice names that id. City rows in `areas` are kept. `011` turns off `properties_prevent_delete` only for that delete. The review columns and guard added by `010` do not block it.

`npm run migrate` applies the file once, inside the migrator's transaction. Running it again is a no-op. To run the file by itself, open the Supabase SQL editor (or `psql` on the direct / session connection, port 5432) and execute `migrations/011_seed_cleanup.sql`. Do not use the transaction pooler for `npm run migrate`. The cleanup does not connect anywhere by itself; nothing in this repository runs it against a hosted database until you point `DATABASE_URL` at that database and run migrate.

## Tests

Create a **second** Supabase project for tests and paste its direct (or session-pooler) URI into `TEST_DATABASE_URL`. `npm test` drops and recreates schema `public` on that database, migrates it, and checks:

- expiry is `scanned_at + 30 days`, and `days_left` follows `now()`
- `days_to_auction` follows `auction_at` and stays null when there is no auction
- photographs use the closed `image_source` list, and AI-generated images are rejected
- the `property-images` bucket is public-read, with writes only for `service_role`, when Storage exists
- `property_documents` is private: anon can read only `property_documents_public`, and the `property-documents` bucket is not public, when Storage exists
- the archive job archives closed rows only, and does not archive by expiry
- `DELETE` on `properties` fails and the row remains
- dedup uses the normalized address and the Jerusalem auction date
- becoming `active` creates one alert per matching subscriber, and a second activation does not duplicate it. The test session is the table owner, which may still set `status` directly; `db/verify_010_admin_review.sql` covers the application-role rejection and `approve_property`
- anon, simulated with `SET ROLE` and `request.jwt.claims`, can only read active listings and cannot insert into the signup tables; `service_role` can read alerts and hidden listings
- signup through `subscribe_to_alerts`, confirmation tokens, unsubscribe, and alerts only for confirmed subscribers (020)
- analytics events are written only through `track_site_event` and read only by admins (021)

- original ads are hidden from anon and from non-admins, a file registers only after it is uploaded, the same file is stored once, links and unlinks are kept and audited, and nothing is deleted

CI runs the same suite against a throwaway Postgres 16 service container (job `database`), with a stub for the Supabase storage schema.

Tests do not connect to `DATABASE_URL` for that reset. They refuse to start when `TEST_DATABASE_URL` is missing, or when it is the same database — or the same Supabase project — as `DATABASE_URL`. A direct URL and a pooler URL for one project count as the same project. Other schemas (`auth`, `storage`, `extensions`) are left in place.
