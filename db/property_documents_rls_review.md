# RLS review: property documents (migration 012)

Reviewed against migrations 006, 007, and 010. 010 does not define a Postgres role named `admin`. Admin means `authenticated` and `is_admin()`.

This file is review notes. It does not change the database. `db/verify_012_property_documents.sql` checks the same rules and rolls back. Neither file was executed against a database as part of writing 012.

## What was checked

- Bucket `property-documents` is inserted with `public = false`. A public bucket would expose bytes at `/storage/v1/object/public/...` without a policy. `public = false` closes that URL.
- No storage policy is created for `anon` or `PUBLIC`. Listing and download through the Storage API fail closed for the anon key.
- Storage `FOR ALL` is granted in policy only to `service_role`, and to `authenticated` when `public.is_admin()` is true. Both policies also require `property_document_object_name_ok(name)`, i.e. `properties/<uuid>/<file>` with one file segment and no `..`.
- `property_documents` has RLS enabled and not forced, matching 006 and 010 so the owner and security-definer functions can still write.
- `anon` has no table privileges on `property_documents`. The anon `SELECT` policy is defense in depth if a later grant appears. It is not the path the site uses.
- `anon`, `authenticated`, and `service_role` have `SELECT` on `property_documents_public` only (anon has nothing else). The view lists safe columns and its `WHERE` calls `property_document_row_is_public`: `approved_for_publish` and the listing is `active` and not archived.
- The view is `security_barrier` and `security_invoker = false`. Anon cannot select the base table, so a security-invoker view would return permission denied. The owner-run view is the tradeoff. `security_barrier` keeps a caller predicate from observing rows the `WHERE` rejects. The view must not be recreated as `SELECT d.*`.
- Hidden from the view: `source_email_from`, `source_email_subject`, `source_message_id`, `extracted_text`, `storage_path`, `sha256`, `approved_by`.
- Writes on the table are `GRANT`ed to `service_role` and `authenticated`. The authenticated policy is `FOR ALL` with `USING` and `WITH CHECK` of `is_admin()`. A logged-in non-admin has the grant and zero rows. `anon` has no insert, update, or delete policy that would succeed, and no grant.
- `property_document_publishable_path(uuid)` is `SECURITY DEFINER`, `search_path = public`, and `EXECUTE` is revoked from `PUBLIC`, `anon`, and `authenticated`. Only `service_role` can call it. It returns the object name or null. Null covers missing, unapproved, and a listing that is not publicly visible, so the HTTP route can use one 404.
- The Next.js route calls that function and then `createSignedUrl` for 600 seconds. It does not select `storage_path` with the anon key. The JSON body is `{ url, expiresAt }` with `Cache-Control: private, no-store`. A failure is `{ error: "unavailable" }` and does not echo the service key.
- `SUPABASE_SERVICE_ROLE_KEY` is read on the server. It is not a `NEXT_PUBLIC_` variable. `readServiceRoleConfig` refuses a value equal to the anon key.
- Ingest inserts `approved_for_publish = false` and does not set `approved_at` or `approved_by`. The approval check requires both stamps before the flag can be true.
- `sha256` is unique per `property_id`. The storage path check ties the uuid segment to `property_id`.
- Audit fits `audit_log` (`insert` / `update`, `table_name = 'property_documents'`). `property_change_proposals` does not fit: its check constraint only allows `reviewed_locked` and `legacy_status`. The trigger is security definer because 010 revoked `INSERT` on `audit_log` from `service_role`. The payload drops `extracted_text` and stores a presence flag and a length.
- MIME is limited to PDF and xlsx. `size_bytes` is 1 through 25 MiB. The bucket update sets the same limit and MIME list when those columns exist.

## Findings

### Medium — hosted `service_role` may bypass storage RLS

006 sets `BYPASSRLS` on `service_role` when the migration role is a superuser. Hosted Supabase does that. Storage policies then do not bind the service key, so a leaked key can upload an object outside `properties/<uuid>/<file>` and can read every `property_documents` row, including drafts and email fields.

Grants still apply, and `CHECK` constraints still apply. The ingest helper refuses a path that fails `isPropertyDocumentStoragePath`. The public route signs only what `property_document_publishable_path` returns.

Mitigation: keep the key off the client and out of logs. Do not add a storage policy for `anon`. Do not mark the bucket public.

### Low — the signed URL is a bearer token for 10 minutes

Supabase puts the object name in the signed URL. Anyone who has the URL can fetch the bytes until it expires. The response must not be cached by a shared cache. The route sets `private, no-store`. 404 is the same for a missing id, a draft, and a hidden listing.

### Low — the public view, not the anon table policy, is what anon actually runs

Because `security_invoker` is false, RLS on `property_documents` does not filter the view. The view's `WHERE` is the control. A later edit that drops the `WHERE` or switches to `d.*` would publish email, extracted text, and the storage path to the anon key.

Mitigation: keep the column list explicit. `test/schema.test.ts` asserts the column set, the barrier flag, and that anon sees only the approved public row. The verify script does the same.

### Low — deleting a row does not delete the object

`ON DELETE CASCADE` removes document rows when a property row is deleted. The storage object remains. With `public = false` and no anon policy, the leftover object is not anonymously readable. A service-role client could still sign it if a row still pointed at it. After the row is gone, the publishable-path function returns null, so the public route will not sign it.

### Note — `extracted_text` is stored for a later RAG chatbot

The column is nullable and absent from the public view. The audit log does not keep the body. When summaries are written, they must go through a server path that does not grant the column to `anon`.

## Verification

- `web` unit tests mock the Supabase client: dedup, rejected types, no delete of a conflicting object, signed URL TTL, 404, and a 503 body that does not contain the thrown message.
- `npm test` at the repo root, when `TEST_DATABASE_URL` points at a disposable database, applies 012 and checks grants, the view, anon visibility, the private bucket, and storage policies. That suite was not run for this change.
- `psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f db/verify_012_property_documents.sql` after 012. The script rolls back.
- `sqlfluff lint --dialect postgres migrations/012_property_documents.sql db/verify_012_property_documents.sql`.
