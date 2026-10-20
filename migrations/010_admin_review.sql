-- Admin allowlist, publication guard, audit log, and ingestion protection.
-- Migrations 001-009 stay as applied.
--
-- Publication rule: anon, authenticated, service_role, and authenticator cannot
-- make a listing active. approve_property(uuid) is the application path, and it
-- runs only for is_admin(). The table owner (migrations, seed, SQL editor) can
-- still set status directly so those existing paths keep working.
--
-- Reviewed listings (reviewed_at is set) ignore service_role upserts. The live
-- row stays as reviewed, including status, and the attempted change is stored
-- in property_change_proposals. Legacy active rows stay active and are flagged
-- legacy_unreviewed; service_role may still edit their content but cannot change
-- status or the archive flags.

-- ---------------------------------------------------------------------------
-- Allowlist
-- ---------------------------------------------------------------------------

CREATE TABLE admin_users (
  user_id uuid PRIMARY KEY,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_users_email_format CHECK (
    email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  )
);

COMMENT ON TABLE admin_users IS
  'Allowlist of auth.users who may call approve_property(). Insert the first row as the database owner in the SQL editor. anon, authenticated, and service_role have no insert grant.';
COMMENT ON COLUMN admin_users.user_id IS
  'Supabase auth.users.id. Foreign key is added below when auth.users exists.';
COMMENT ON COLUMN admin_users.email IS
  'Admin email, stored for the allowlist. Not a login.';

CREATE UNIQUE INDEX admin_users_email_lower_idx ON admin_users (lower(email));

-- Hosted Supabase has auth.users. The local test database does not, and this
-- migration must still apply there. The column stays a uuid either way.
DO $$
BEGIN
  IF to_regclass('auth.users') IS NULL THEN
    RAISE NOTICE 'auth.users is absent; admin_users.user_id has no foreign key';
    RETURN;
  END IF;

  ALTER TABLE admin_users
    ADD CONSTRAINT admin_users_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;
END $$;

-- Mirrors auth.uid(): JWT sub, then the official function when the auth schema exists.
-- Not granted to API roles, so PostgREST does not expose it.
CREATE OR REPLACE FUNCTION request_user_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  uid uuid;
  raw text;
BEGIN
  IF to_regprocedure('auth.uid()') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT auth.uid()' INTO uid;
      RETURN uid;
    EXCEPTION
      WHEN undefined_function OR invalid_schema_name OR insufficient_privilege THEN
        NULL;
    END;
  END IF;

  raw := NULLIF(current_setting('request.jwt.claim.sub', true), '');
  IF raw IS NULL THEN
    raw := NULLIF(current_setting('request.jwt.claims', true), '');
    IF raw IS NOT NULL THEN
      raw := raw::jsonb ->> 'sub';
    END IF;
  END IF;

  IF raw IS NULL OR btrim(raw) = '' THEN
    RETURN NULL;
  END IF;

  RETURN raw::uuid;
EXCEPTION
  WHEN invalid_text_representation OR invalid_parameter_value THEN
    RETURN NULL;
END;
$$;

COMMENT ON FUNCTION request_user_id() IS
  'Current JWT subject as uuid. Uses auth.uid() when that function exists, otherwise request.jwt.claim.sub / request.jwt.claims. Returns null when the claim is missing or not a uuid.';

CREATE OR REPLACE FUNCTION is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = public.request_user_id()
  );
$$;

COMMENT ON FUNCTION is_admin() IS
  'True when the current JWT user is in admin_users. SECURITY DEFINER and STABLE so row policies can call it; the owner reads the allowlist, so callers do not need SELECT on admin_users. False when there is no user id.';

REVOKE ALL ON FUNCTION request_user_id() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION is_admin() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;

-- ---------------------------------------------------------------------------
-- Audit log and ingestion proposals
-- ---------------------------------------------------------------------------

CREATE TABLE audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name text NOT NULL,
  row_id uuid NOT NULL,
  action text NOT NULL,
  old jsonb,
  new jsonb,
  actor uuid,
  at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT audit_log_action_check CHECK (action IN ('insert', 'update', 'status_change')),
  CONSTRAINT audit_log_table_name_not_blank CHECK (length(btrim(table_name)) > 0)
);

COMMENT ON TABLE audit_log IS
  'Append-only history of property inserts, edits, and status changes. Written by the audit trigger as the table owner. API roles cannot insert, update, or delete.';
COMMENT ON COLUMN audit_log.actor IS
  'JWT user id at the time of the write. Null for the database owner and for service_role.';
COMMENT ON COLUMN audit_log.old IS
  'Row before the write. Null on insert.';
COMMENT ON COLUMN audit_log.new IS
  'Row after the write.';

CREATE INDEX audit_log_table_row_at_idx ON audit_log (table_name, row_id, at DESC);
CREATE INDEX audit_log_at_idx ON audit_log (at DESC);

CREATE TABLE property_change_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE RESTRICT,
  proposed jsonb NOT NULL,
  previous jsonb NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  CONSTRAINT property_change_proposals_reason_check CHECK (
    reason IN ('reviewed_locked', 'legacy_status')
  ),
  CONSTRAINT property_change_proposals_status_check CHECK (
    status IN ('pending', 'accepted', 'rejected', 'superseded')
  ),
  CONSTRAINT property_change_proposals_payload_objects CHECK (
    jsonb_typeof(proposed) = 'object' AND jsonb_typeof(previous) = 'object'
  ),
  CONSTRAINT property_change_proposals_review_check CHECK (
    (
      status IN ('pending', 'superseded')
      AND reviewed_at IS NULL
      AND reviewed_by IS NULL
    )
    OR (
      status IN ('accepted', 'rejected')
      AND reviewed_at IS NOT NULL
    )
  )
);

COMMENT ON TABLE property_change_proposals IS
  'Changes a service_role upsert tried to apply to a reviewed or legacy listing. Pending rows are the latest attempt per property. Nothing here is applied automatically; an admin reads them and edits the listing separately.';
COMMENT ON COLUMN property_change_proposals.reason IS
  'reviewed_locked: the listing has reviewed_at and the published row was left unchanged. legacy_status: an unreviewed legacy listing kept its status and archive flags; other columns may have been updated.';
COMMENT ON COLUMN property_change_proposals.proposed IS
  'Incoming values of the fields the trigger refused to publish.';
COMMENT ON COLUMN property_change_proposals.previous IS
  'Published values of those same fields.';

CREATE INDEX property_change_proposals_property_idx
  ON property_change_proposals (property_id, created_at DESC);

CREATE UNIQUE INDEX property_change_proposals_one_pending_idx
  ON property_change_proposals (property_id)
  WHERE status = 'pending';

-- Called only from the properties guard trigger. A direct RPC call is rejected.
CREATE OR REPLACE FUNCTION record_property_change_proposal(
  p_property_id uuid,
  p_proposed jsonb,
  p_previous jsonb,
  p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_id uuid;
BEGIN
  IF pg_catalog.pg_trigger_depth() < 1 THEN
    RAISE EXCEPTION 'property change proposals are recorded only by the properties trigger'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.property_change_proposals
  SET status = 'superseded'
  WHERE property_id = p_property_id
    AND status = 'pending';

  INSERT INTO public.property_change_proposals (property_id, proposed, previous, reason)
  VALUES (p_property_id, p_proposed, p_previous, p_reason)
  RETURNING id INTO new_id;

  RETURN new_id;
END;
$$;

COMMENT ON FUNCTION record_property_change_proposal(uuid, jsonb, jsonb, text) IS
  'Inserts one pending proposal and supersedes the previous pending row for that property. SECURITY DEFINER so service_role does not need write grants. Refuses calls from outside a trigger.';

REVOKE ALL ON FUNCTION record_property_change_proposal(uuid, jsonb, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION record_property_change_proposal(uuid, jsonb, jsonb, text)
  TO service_role;

-- ---------------------------------------------------------------------------
-- Review columns. Existing active rows stay active and are flagged.
-- ---------------------------------------------------------------------------

ALTER TABLE properties
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN reviewed_by uuid,
  ADD COLUMN legacy_unreviewed boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT properties_review_pair CHECK (
    (reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
  ),
  ADD CONSTRAINT properties_legacy_unreviewed_means_unreviewed CHECK (
    NOT legacy_unreviewed OR reviewed_at IS NULL
  );

COMMENT ON COLUMN properties.reviewed_at IS
  'When an admin last approved this listing through approve_property(). Null means not reviewed, including legacy_unreviewed rows that are still active.';
COMMENT ON COLUMN properties.reviewed_by IS
  'auth.users id of the admin who last approved the listing. Not a foreign key, so deleting the user keeps the historical id. Not on properties_with_days_left. anon and authenticated have no SELECT on this column.';
COMMENT ON COLUMN properties.legacy_unreviewed IS
  'True only for listings that were already active when review columns were added. They stay published. Or decides later whether to approve or unpublish them. Cleared by approve_property().';

CREATE INDEX properties_legacy_unreviewed_idx
  ON properties (id)
  WHERE legacy_unreviewed;

-- properties_before_write bumps updated_at and rebuilds dedup_key on every update.
-- This backfill must not rewrite either, and it must not be audited.
ALTER TABLE properties DISABLE TRIGGER properties_before_write;

UPDATE properties
SET legacy_unreviewed = true
WHERE status = 'active'
  AND reviewed_at IS NULL;

ALTER TABLE properties ENABLE TRIGGER properties_before_write;

-- ---------------------------------------------------------------------------
-- Guards. properties_guard_publication sorts after properties_before_write.
-- It is SECURITY INVOKER on purpose: current_user is the writer. Inside
-- approve_property (SECURITY DEFINER) the writer is the function owner, so
-- that update is not an application-role write. Do not mark this trigger
-- SECURITY DEFINER, and do not trust a session GUC — service_role can set one.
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
      IF entry.key = ANY (bookkeeping) THEN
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
  'BEFORE write guard. Application roles cannot transition status to active. service_role cannot mutate a reviewed listing and cannot change status or archive flags on a legacy_unreviewed listing. SECURITY INVOKER so current_user is the writer.';

CREATE TRIGGER properties_guard_publication
  BEFORE INSERT OR UPDATE ON properties
  FOR EACH ROW
  EXECUTE FUNCTION properties_guard_publication();

CREATE OR REPLACE FUNCTION properties_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  action_name text;
  row_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND to_jsonb(OLD) = to_jsonb(NEW) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    action_name := 'insert';
    row_id := NEW.id;
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    action_name := 'status_change';
    row_id := NEW.id;
  ELSIF TG_OP = 'UPDATE' THEN
    action_name := 'update';
    row_id := NEW.id;
  ELSE
    action_name := 'update';
    row_id := OLD.id;
  END IF;

  INSERT INTO public.audit_log (table_name, row_id, action, old, new, actor)
  VALUES (
    'properties',
    row_id,
    action_name,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END,
    public.request_user_id()
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

COMMENT ON FUNCTION properties_audit() IS
  'Writes audit_log for property inserts, edits, and status changes. Skips a no-op update, including a service_role upsert that the guard restored. SECURITY DEFINER so the writer does not need insert on audit_log.';

CREATE TRIGGER properties_audit
  AFTER INSERT OR UPDATE ON properties
  FOR EACH ROW
  EXECUTE FUNCTION properties_audit();

REVOKE ALL ON FUNCTION properties_guard_publication() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION properties_audit() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION properties_guard_publication() TO service_role;
GRANT EXECUTE ON FUNCTION properties_audit() TO service_role;

-- ---------------------------------------------------------------------------
-- Approval. Runs as the owner, so the guard does not treat it as an
-- application-role write. is_admin() is what makes it admin-only.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION approve_property(p_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  reviewer uuid;
  updated_id uuid;
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'approve_property requires an id'
      USING ERRCODE = '22023';
  END IF;

  reviewer := public.request_user_id();
  IF reviewer IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'approve_property requires an admin'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.properties
  SET
    status = 'active',
    reviewed_at = clock_timestamp(),
    reviewed_by = reviewer,
    legacy_unreviewed = false
  WHERE id = p_id
    AND NOT is_archived
  RETURNING id INTO updated_id;

  IF updated_id IS NULL THEN
    RAISE EXCEPTION 'property % cannot be approved (missing or archived)', p_id
      USING ERRCODE = 'P0002';
  END IF;

  RETURN updated_id;
END;
$$;

COMMENT ON FUNCTION approve_property(uuid) IS
  'Admin-only publication. Sets status to active, stamps reviewed_at and reviewed_by, and clears legacy_unreviewed. Refuses a missing or archived row. Direct status updates by application roles are rejected by properties_guard_publication.';

REVOKE ALL ON FUNCTION approve_property(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION approve_property(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Privileges. Supabase default privileges grant new tables to anon,
-- authenticated, and service_role. Revoke those, then grant reads back.
-- service_role does not get write: a leaked service key must not mint admins,
-- rewrite audit_log, or forge proposals. Hosted BYPASSRLS does not bypass GRANT.
-- ---------------------------------------------------------------------------

ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_change_proposals ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON admin_users FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON audit_log FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON property_change_proposals FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON admin_users TO authenticated, service_role;
GRANT SELECT ON audit_log TO authenticated, service_role;
GRANT SELECT ON property_change_proposals TO authenticated, service_role;

CREATE POLICY admin_users_admin_select
  ON admin_users
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY admin_users_service_select
  ON admin_users
  FOR SELECT
  TO service_role
  USING (true);

CREATE POLICY audit_log_admin_select
  ON audit_log
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY audit_log_service_select
  ON audit_log
  FOR SELECT
  TO service_role
  USING (true);

CREATE POLICY property_change_proposals_admin_select
  ON property_change_proposals
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY property_change_proposals_service_select
  ON property_change_proposals
  FOR SELECT
  TO service_role
  USING (true);

-- The public catalog must not carry the reviewer id or the review flags.
-- An explicit list, not p.*, so a later column is not published by accident.
-- proposals live on property_change_proposals and are not in this view.
-- A table-level SELECT cannot be narrowed with REVOKE on a column, so replace
-- anon's table grant with the public columns only. service_role keeps ALL
-- from migration 006, including the review columns. authenticated had no
-- table SELECT and still does not.
REVOKE SELECT ON properties FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  lawyer_email,
  law_firm,
  address,
  city,
  property_type,
  name,
  normalized_address,
  area_id,
  size_sqm,
  min_price,
  auction_at,
  market_comparison,
  avg_price_per_sqm,
  recommended_bid,
  receiver_id,
  document_url,
  status,
  scanned_at,
  expires_at,
  is_archived,
  archived_at,
  dedup_key,
  created_at,
  updated_at,
  image_url,
  image_source,
  image_is_illustrative,
  image_captured_at,
  lawyer_phone,
  gush,
  helka,
  sub_helka,
  rooms
) ON properties TO anon;

-- The view from 009 expanded p.* before these columns existed.
-- CREATE OR REPLACE cannot insert columns ahead of days_left, so drop and recreate.
DROP VIEW properties_with_days_left;

CREATE VIEW properties_with_days_left
WITH (security_invoker = true) AS
SELECT
  p.id,
  p.lawyer_email,
  p.law_firm,
  p.address,
  p.city,
  p.property_type,
  p.name,
  p.normalized_address,
  p.area_id,
  p.size_sqm,
  p.min_price,
  p.auction_at,
  p.market_comparison,
  p.avg_price_per_sqm,
  p.recommended_bid,
  p.receiver_id,
  p.document_url,
  p.status,
  p.scanned_at,
  p.expires_at,
  p.is_archived,
  p.archived_at,
  p.dedup_key,
  p.created_at,
  p.updated_at,
  p.image_url,
  p.image_source,
  p.image_is_illustrative,
  p.image_captured_at,
  p.lawyer_phone,
  p.gush,
  p.helka,
  p.sub_helka,
  p.rooms,
  FLOOR(EXTRACT(EPOCH FROM (p.expires_at - now())) / 86400)::integer AS days_left,
  CASE
    WHEN p.auction_at IS NULL THEN NULL
    ELSE FLOOR(EXTRACT(EPOCH FROM (p.auction_at - now())) / 86400)::integer
  END AS days_to_auction
FROM properties p;

COMMENT ON VIEW properties_with_days_left IS
  'Public listing columns plus days_left (whole days until expires_at) and days_to_auction (whole days until auction_at, null when there is no auction). Both use now() and are negative after that instant. security_invoker so property row security applies. Omits reviewed_at, reviewed_by, and legacy_unreviewed. Photographs are never AI-generated.';

-- Recreating the view picks up Supabase default privileges, which grant anon and
-- authenticated INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER.
-- anon and authenticated may only select this view.
REVOKE ALL ON properties_with_days_left FROM PUBLIC, anon, authenticated;
GRANT SELECT ON properties_with_days_left TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Rollback (not applied). The migrate runner has no down migrations.
-- Run this by hand, as the owner, only when nothing depends on 010 anymore.
-- The view has to be dropped before the new columns, then recreated as in 009.
--
-- BEGIN;
-- DROP TRIGGER IF EXISTS properties_audit ON properties;
-- DROP TRIGGER IF EXISTS properties_guard_publication ON properties;
-- DROP VIEW IF EXISTS properties_with_days_left;
-- DROP FUNCTION IF EXISTS approve_property(uuid);
-- DROP FUNCTION IF EXISTS properties_audit();
-- DROP FUNCTION IF EXISTS properties_guard_publication();
-- DROP FUNCTION IF EXISTS record_property_change_proposal(uuid, jsonb, jsonb, text);
-- DROP FUNCTION IF EXISTS is_admin();
-- DROP FUNCTION IF EXISTS request_user_id();
-- ALTER TABLE properties
--   DROP CONSTRAINT IF EXISTS properties_review_pair,
--   DROP CONSTRAINT IF EXISTS properties_legacy_unreviewed_means_unreviewed,
--   DROP COLUMN IF EXISTS reviewed_at,
--   DROP COLUMN IF EXISTS reviewed_by,
--   DROP COLUMN IF EXISTS legacy_unreviewed;
-- DROP TABLE IF EXISTS property_change_proposals;
-- DROP TABLE IF EXISTS audit_log;
-- DROP TABLE IF EXISTS admin_users;
-- CREATE VIEW properties_with_days_left
-- WITH (security_invoker = true) AS
-- SELECT
--   p.*,
--   FLOOR(EXTRACT(EPOCH FROM (p.expires_at - now())) / 86400)::integer AS days_left,
--   CASE
--     WHEN p.auction_at IS NULL THEN NULL
--     ELSE FLOOR(EXTRACT(EPOCH FROM (p.auction_at - now())) / 86400)::integer
--   END AS days_to_auction
-- FROM properties p;
-- COMMENT ON VIEW properties_with_days_left IS
--   'Properties plus days_left (whole days until expires_at, record expiry) and days_to_auction (whole days until auction_at, null when there is no auction). Both use now() and are negative after that instant. security_invoker so property row security applies. Includes lawyer_phone, gush, helka, sub_helka, and rooms. Photographs are never AI-generated.';
-- REVOKE ALL ON properties_with_days_left FROM anon, authenticated;
-- GRANT SELECT ON properties_with_days_left TO anon, authenticated, service_role;
-- DELETE FROM schema_migrations WHERE version = '010_admin_review.sql';
-- COMMIT;
-- ---------------------------------------------------------------------------
