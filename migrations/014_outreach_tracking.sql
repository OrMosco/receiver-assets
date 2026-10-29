-- Lawyer outreach tracking. Internal only: not on properties_with_days_left,
-- and anon/authenticated have no SELECT on these columns or on the log.
--
-- Ordering: 010_admin_review.sql and 011_seed_cleanup.sql are already applied
-- and sort first. 012 and 013 are reserved by open PRs
-- (012_property_documents.sql, 012_ad_sources.sql, 013_property_location.sql)
-- and are not in this tree. This file does not read those objects.
--
-- 010's properties_guard_publication copies every stored column back from OLD
-- when service_role updates a reviewed listing, then stores the attempt as a
-- proposal. That would discard outreach writes. This file replaces that
-- function so the outreach columns stay as written. Published columns are
-- still pinned, and a change that touches only outreach columns does not
-- create a proposal. properties_audit is unchanged: it does not block the
-- write, it records the new row in audit_log, which anon cannot read.
--
-- 013 replaces the same function and recreates the view. Whichever of 013 and
-- 014 runs last has to keep both behaviors: pin 013's location columns, and
-- leave these outreach columns writable and off the view. Re-applying the 010
-- or 013 function body after this file pins outreach again.
--
-- The view is not recreated. 010 already lists its columns, so new columns
-- are not published. Anon has column SELECT, not table SELECT, so new columns
-- are not granted either. The REVOKE below makes that explicit.

ALTER TABLE properties
  ADD COLUMN outreach_status text NOT NULL DEFAULT 'not_sent',
  ADD COLUMN outreach_sent_at timestamptz,
  ADD COLUMN outreach_replied_at timestamptz,
  ADD COLUMN outreach_reply_has_documents boolean NOT NULL DEFAULT false,
  ADD COLUMN outreach_reply_summary text,
  ADD COLUMN outreach_reply_count integer NOT NULL DEFAULT 0,
  ADD COLUMN not_receivership boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT properties_outreach_status_check CHECK (
    outreach_status IN ('not_sent', 'sent', 'replied', 'no_reply', 'bounced')
  ),
  ADD CONSTRAINT properties_outreach_reply_count_nonnegative CHECK (
    outreach_reply_count >= 0
  );

COMMENT ON COLUMN properties.outreach_status IS
  'Lawyer outreach: not_sent, sent, replied, no_reply, or bounced. Default not_sent. Internal. Not on properties_with_days_left. anon and authenticated have no SELECT.';
COMMENT ON COLUMN properties.outreach_sent_at IS
  'When the latest outbound message was sent, unless a reply already arrived. Null when nothing has been sent. Internal. Not on the public view.';
COMMENT ON COLUMN properties.outreach_replied_at IS
  'When the latest inbound reply was received (the log row sent_at, or the write time when that is null). Internal. Not on the public view.';
COMMENT ON COLUMN properties.outreach_reply_has_documents IS
  'True once any inbound reply had an attachment. Later replies do not clear it. Internal. Not on the public view.';
COMMENT ON COLUMN properties.outreach_reply_summary IS
  'Short internal note about the reply. Not filled by the log trigger. Not on the public view.';
COMMENT ON COLUMN properties.outreach_reply_count IS
  'Number of inbound log rows applied. Internal. Not on the public view.';
COMMENT ON COLUMN properties.not_receivership IS
  'True when the lawyer said this is an ordinary sale, not a court-receiver sale. Internal. Not on the public view.';

CREATE INDEX properties_outreach_status_idx
  ON properties (outreach_status)
  WHERE outreach_status <> 'not_sent';

-- Column privileges, not a table privilege. service_role keeps table-level ALL
-- from migration 006, which already covers these columns.
REVOKE SELECT (
  outreach_status,
  outreach_sent_at,
  outreach_replied_at,
  outreach_reply_has_documents,
  outreach_reply_summary,
  outreach_reply_count,
  not_receivership
) ON properties FROM PUBLIC, anon, authenticated;

COMMENT ON VIEW properties_with_days_left IS
  'Public listing columns plus days_left (whole days until expires_at) and days_to_auction (whole days until auction_at, null when there is no auction). Both use now() and are negative after that instant. security_invoker so property row security applies. Omits reviewed_at, reviewed_by, legacy_unreviewed, and the lawyer-outreach columns. Photographs are never AI-generated.';

-- ---------------------------------------------------------------------------
-- Reviewed listings stay pinned, except the outreach columns. Those are not
-- published, and service_role (the outreach job) has to be able to write them.
-- SECURITY INVOKER stays: current_user is the writer. Do not mark this
-- SECURITY DEFINER.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION properties_guard_publication()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  writer text := current_user;
  new_json jsonb;
  old_json jsonb;
  entry record;
  diff_new jsonb := '{}'::jsonb;
  diff_old jsonb := '{}'::jsonb;
  pinned_new jsonb := '{}'::jsonb;
  pinned_old jsonb := '{}'::jsonb;
  bookkeeping text[] := ARRAY[
    'id',
    'created_at',
    'updated_at',
    'normalized_address',
    'dedup_key',
    'expires_at'
  ];
  -- Writable by service_role on a reviewed listing. Not publication fields.
  -- Excluded from the proposal diff and not copied back from OLD.
  outreach_columns text[] := ARRAY[
    'outreach_status',
    'outreach_sent_at',
    'outreach_replied_at',
    'outreach_reply_has_documents',
    'outreach_reply_summary',
    'outreach_reply_count',
    'not_receivership'
  ];
BEGIN
  IF TG_OP = 'UPDATE'
     AND writer = 'service_role'
     AND OLD.reviewed_at IS NOT NULL
  THEN
    new_json := to_jsonb(NEW) - 'expires_at';
    old_json := to_jsonb(OLD) - 'expires_at';

    FOR entry IN
      SELECT key, value
      FROM jsonb_each(new_json)
    LOOP
      IF entry.key = ANY (bookkeeping) OR entry.key = ANY (outreach_columns) THEN
        CONTINUE;
      END IF;
      IF entry.value IS DISTINCT FROM (old_json -> entry.key) THEN
        diff_new := diff_new || jsonb_build_object(entry.key, entry.value);
        diff_old := diff_old || jsonb_build_object(entry.key, old_json -> entry.key);
      END IF;
    END LOOP;

    IF diff_new <> '{}'::jsonb THEN
      PERFORM public.record_property_change_proposal(OLD.id, diff_new, diff_old, 'reviewed_locked');
    END IF;

    -- Explicit columns so the generated expires_at is not assigned.
    -- A new stored column on properties must be added here; otherwise a
    -- service_role upsert can publish it onto a reviewed listing.
    -- Outreach columns are the exception: they are internal and stay as NEW.
    -- A reviewed listing keeps its published updated_at when only those change.
    NEW.lawyer_email := OLD.lawyer_email;
    NEW.lawyer_phone := OLD.lawyer_phone;
    NEW.law_firm := OLD.law_firm;
    NEW.address := OLD.address;
    NEW.city := OLD.city;
    NEW.property_type := OLD.property_type;
    NEW.name := OLD.name;
    NEW.normalized_address := OLD.normalized_address;
    NEW.area_id := OLD.area_id;
    NEW.size_sqm := OLD.size_sqm;
    NEW.min_price := OLD.min_price;
    NEW.auction_at := OLD.auction_at;
    NEW.market_comparison := OLD.market_comparison;
    NEW.avg_price_per_sqm := OLD.avg_price_per_sqm;
    NEW.recommended_bid := OLD.recommended_bid;
    NEW.receiver_id := OLD.receiver_id;
    NEW.document_url := OLD.document_url;
    NEW.image_url := OLD.image_url;
    NEW.image_source := OLD.image_source;
    NEW.image_is_illustrative := OLD.image_is_illustrative;
    NEW.image_captured_at := OLD.image_captured_at;
    NEW.gush := OLD.gush;
    NEW.helka := OLD.helka;
    NEW.sub_helka := OLD.sub_helka;
    NEW.rooms := OLD.rooms;
    NEW.status := OLD.status;
    NEW.scanned_at := OLD.scanned_at;
    NEW.is_archived := OLD.is_archived;
    NEW.archived_at := OLD.archived_at;
    NEW.dedup_key := OLD.dedup_key;
    NEW.created_at := OLD.created_at;
    NEW.updated_at := OLD.updated_at;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.legacy_unreviewed := OLD.legacy_unreviewed;
    RETURN NEW;
  END IF;

  -- Legacy rows stay published until Or decides. Content edits still apply.
  -- Status and archive flags do not, including a reset to 'new'.
  IF TG_OP = 'UPDATE'
     AND writer = 'service_role'
     AND OLD.legacy_unreviewed
     AND OLD.reviewed_at IS NULL
     AND (
       NEW.status IS DISTINCT FROM OLD.status
       OR NEW.is_archived IS DISTINCT FROM OLD.is_archived
       OR NEW.archived_at IS DISTINCT FROM OLD.archived_at
     )
  THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      pinned_new := pinned_new || jsonb_build_object('status', to_jsonb(NEW.status));
      pinned_old := pinned_old || jsonb_build_object('status', to_jsonb(OLD.status));
    END IF;
    IF NEW.is_archived IS DISTINCT FROM OLD.is_archived
       OR NEW.archived_at IS DISTINCT FROM OLD.archived_at
    THEN
      pinned_new := pinned_new || jsonb_build_object(
        'is_archived', to_jsonb(NEW.is_archived),
        'archived_at', to_jsonb(NEW.archived_at)
      );
      pinned_old := pinned_old || jsonb_build_object(
        'is_archived', to_jsonb(OLD.is_archived),
        'archived_at', to_jsonb(OLD.archived_at)
      );
    END IF;

    PERFORM public.record_property_change_proposal(OLD.id, pinned_new, pinned_old, 'legacy_status');
    NEW.status := OLD.status;
    NEW.is_archived := OLD.is_archived;
    NEW.archived_at := OLD.archived_at;

    -- A status-only attempt should not look like an edit. properties_before_write
    -- already bumped updated_at; put the bookkeeping back when content is unchanged
    -- so the audit trigger sees a no-op. expires_at is generated and is not assigned.
    new_json := to_jsonb(NEW) - 'expires_at';
    old_json := to_jsonb(OLD) - 'expires_at';
    IF (new_json - 'id' - 'created_at' - 'updated_at' - 'normalized_address' - 'dedup_key')
       = (old_json - 'id' - 'created_at' - 'updated_at' - 'normalized_address' - 'dedup_key')
    THEN
      NEW.updated_at := OLD.updated_at;
      NEW.normalized_address := OLD.normalized_address;
      NEW.dedup_key := OLD.dedup_key;
      NEW.lawyer_email := OLD.lawyer_email;
      NEW.lawyer_phone := OLD.lawyer_phone;
    END IF;
  END IF;

  IF writer IN ('anon', 'authenticated', 'service_role', 'authenticator')
     AND NEW.status = 'active'
  THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'status can become active only through approve_property()'
        USING ERRCODE = '42501';
    ELSIF OLD.status IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'status can become active only through approve_property()'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION properties_guard_publication() IS
  'BEFORE write guard. Application roles cannot transition status to active. service_role cannot mutate published columns on a reviewed listing, and cannot change status or archive flags on a legacy_unreviewed listing. Outreach columns stay writable on a reviewed listing and are not proposed. SECURITY INVOKER so current_user is the writer.';

REVOKE ALL ON FUNCTION properties_guard_publication() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION properties_guard_publication() TO service_role;

-- ---------------------------------------------------------------------------
-- One row per message. Inserting applies the property columns. Updating a log
-- row does not recompute them. DELETE on properties is still rejected by
-- properties_prevent_delete; ON DELETE CASCADE runs only when that trigger
-- is off (seed cleanup).
-- ---------------------------------------------------------------------------

CREATE TABLE property_outreach_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  direction text NOT NULL,
  sent_at timestamptz,
  counterpart_email text,
  subject text,
  has_attachments boolean NOT NULL DEFAULT false,
  attachment_count integer NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT property_outreach_log_direction_check CHECK (direction IN ('out', 'in')),
  CONSTRAINT property_outreach_log_attachment_count_nonnegative CHECK (attachment_count >= 0),
  CONSTRAINT property_outreach_log_counterpart_email_format CHECK (
    counterpart_email IS NULL
    OR counterpart_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  )
);

COMMENT ON TABLE property_outreach_log IS
  'Inbound and outbound lawyer emails for one property. service_role only. anon and authenticated have no grants. Row security is enabled and not forced, so the owner can still write.';
COMMENT ON COLUMN property_outreach_log.direction IS
  'out: we sent. in: the lawyer replied.';
COMMENT ON COLUMN property_outreach_log.sent_at IS
  'When the message was sent or received. The property trigger copies it onto outreach_sent_at or outreach_replied_at.';
COMMENT ON COLUMN property_outreach_log.counterpart_email IS
  'The other party on this message. Not the public listing contact by itself.';
COMMENT ON COLUMN property_outreach_log.has_attachments IS
  'True when this message had files. An inbound true sets properties.outreach_reply_has_documents.';
COMMENT ON COLUMN property_outreach_log.attachment_count IS
  'Number of files on this message. Greater than 0 counts as attachments for the property flag.';

CREATE INDEX property_outreach_log_property_idx
  ON property_outreach_log (property_id, created_at DESC);

-- SECURITY INVOKER so the properties guard sees the writer. service_role goes
-- through the outreach exception above. The owner does not take that branch.
CREATE OR REPLACE FUNCTION property_outreach_log_apply()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.direction = 'in' THEN
    UPDATE public.properties
    SET
      outreach_status = 'replied',
      outreach_replied_at = COALESCE(NEW.sent_at, clock_timestamp()),
      outreach_reply_count = outreach_reply_count + 1,
      outreach_reply_has_documents = (
        outreach_reply_has_documents
        OR NEW.has_attachments
        OR NEW.attachment_count > 0
      )
    WHERE id = NEW.property_id;
  ELSIF NEW.direction = 'out' THEN
    -- Already replied: leave status and outreach_sent_at alone.
    UPDATE public.properties
    SET
      outreach_status = 'sent',
      outreach_sent_at = COALESCE(NEW.sent_at, clock_timestamp())
    WHERE id = NEW.property_id
      AND outreach_status IS DISTINCT FROM 'replied';
  ELSE
    RAISE EXCEPTION 'outreach direction % is not out or in', NEW.direction
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION property_outreach_log_apply() IS
  'AFTER INSERT on property_outreach_log. in: status replied, replied_at, reply_count + 1, has_documents if this message has attachments. out: status sent and sent_at, unless the listing is already replied. SECURITY INVOKER. Does not set summary, not_receivership, no_reply, or bounced.';

CREATE TRIGGER property_outreach_log_apply
  AFTER INSERT ON property_outreach_log
  FOR EACH ROW
  EXECUTE FUNCTION property_outreach_log_apply();

REVOKE ALL ON FUNCTION property_outreach_log_apply() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION property_outreach_log_apply() TO service_role;

-- Supabase grants new tables to anon, authenticated, and service_role.
-- Revoke those, then grant the service role only. No anon or authenticated
-- policy: with row security on, a leftover grant still returns nothing.
ALTER TABLE property_outreach_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON property_outreach_log FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON property_outreach_log TO service_role;

CREATE POLICY property_outreach_log_service_all
  ON property_outreach_log
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ---------------------------------------------------------------------------
-- Rollback (not applied). The migrate runner has no down migrations.
-- Run this by hand, as the owner, only when nothing depends on 014 anymore.
-- Restore properties_guard_publication from 010_admin_review.sql before
-- dropping the columns, or the next property update fails on missing fields.
-- Do not re-apply 013's function afterward without putting the outreach
-- exception back. The view was not changed; its comment can stay or be reset.
--
-- BEGIN;
-- -- 1. Put properties_guard_publication back to the body in 010_admin_review.sql
-- --    before dropping the columns. The 014 body reads them.
-- DROP TRIGGER IF EXISTS property_outreach_log_apply ON property_outreach_log;
-- DROP FUNCTION IF EXISTS property_outreach_log_apply();
-- DROP TABLE IF EXISTS property_outreach_log;
-- DROP INDEX IF EXISTS properties_outreach_status_idx;
-- ALTER TABLE properties
--   DROP CONSTRAINT IF EXISTS properties_outreach_status_check,
--   DROP CONSTRAINT IF EXISTS properties_outreach_reply_count_nonnegative,
--   DROP COLUMN IF EXISTS outreach_status,
--   DROP COLUMN IF EXISTS outreach_sent_at,
--   DROP COLUMN IF EXISTS outreach_replied_at,
--   DROP COLUMN IF EXISTS outreach_reply_has_documents,
--   DROP COLUMN IF EXISTS outreach_reply_summary,
--   DROP COLUMN IF EXISTS outreach_reply_count,
--   DROP COLUMN IF EXISTS not_receivership;
-- DELETE FROM schema_migrations WHERE version = '014_outreach_tracking.sql';
-- COMMIT;
-- ---------------------------------------------------------------------------
