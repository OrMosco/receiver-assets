-- Stop archiving listings 30 days after they were scanned.
--
-- archive_expired_properties() (005) archived every row whose expires_at
-- (scanned_at + 30 days) had passed, as well as closed rows. The daily pg_cron
-- job ran it, and anon cannot read archived rows (006), so active listings
-- disappeared from the site 30 days after the scan, even when the auction was
-- still open. Found on 16/11/2026, when only 5 listings were left on the site.
--
-- From now on the job archives closed listings only. An active listing stays on
-- the site until it is closed. A listing whose auction date has passed still
-- shows, with the "date passed" badge. expires_at and days_left stay in the
-- schema, but nothing hides a listing because of them.
--
-- CREATE OR REPLACE keeps the signature, the owner, and the existing grants.
-- The function stays SECURITY INVOKER, as in 005.

CREATE OR REPLACE FUNCTION archive_expired_properties(p_now timestamptz DEFAULT now())
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  archived_count integer;
BEGIN
  UPDATE properties
  SET
    is_archived = true,
    archived_at = p_now
  WHERE NOT is_archived
    AND status = 'closed';

  GET DIAGNOSTICS archived_count = ROW_COUNT;
  RETURN archived_count;
END;
$$;

COMMENT ON FUNCTION archive_expired_properties(timestamptz) IS
  'Daily job: soft-archive closed properties only. Listings are not archived by expires_at (since 024). Schedule with npm run archive or pg_cron (see db/schedule_archive_pg_cron.sql).';

-- Bring back the active listings that were hidden only because they expired.
-- Closed and not_relevant rows stay archived. scanned_at is not touched, so
-- expires_at and days_left keep their values. Changing is_archived does not
-- change status, so no new alerts are created.
UPDATE properties
SET
  is_archived = false,
  archived_at = NULL
WHERE is_archived
  AND status = 'active';
