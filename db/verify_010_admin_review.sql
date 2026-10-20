-- Checks migration 010. Opens a transaction and rolls it back, so a full run
-- leaves no rows behind. Run as the migration owner, after 010 is applied.
-- Do not delete the final ROLLBACK.
--
--   psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f db/verify_010_admin_review.sql
--
-- On Supabase, if auth.users exists it must already contain the user you want
-- to treat as the admin. This script does not create auth users.

BEGIN;

DO $verify$
DECLARE
  admin_id uuid;
  other_id uuid;
  draft_id uuid;
  legacy_id uuid;
  reviewed_id uuid;
  stamp_at timestamptz;
  stamp_by uuid;
  price numeric;
  approved boolean;
  still_legacy boolean;
  proposal_count integer;
  pending_count integer;
  audit_count integer;
  visible_count integer;
  volatile_flag "char";
  definer boolean;
  rel_rls boolean;
BEGIN
  IF to_regclass('public.admin_users') IS NULL
     OR to_regclass('public.audit_log') IS NULL
     OR to_regclass('public.property_change_proposals') IS NULL
     OR to_regprocedure('public.is_admin()') IS NULL
     OR to_regprocedure('public.approve_property(uuid)') IS NULL
  THEN
    RAISE EXCEPTION 'migration 010 objects are missing';
  END IF;

  SELECT p.prosecdef, p.provolatile
  INTO definer, volatile_flag
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'is_admin'
    AND pg_get_function_identity_arguments(p.oid) = '';

  IF definer IS DISTINCT FROM true OR volatile_flag IS DISTINCT FROM 's' THEN
    RAISE EXCEPTION 'is_admin() must be SECURITY DEFINER and STABLE (definer=%, volatile=%)',
      definer, volatile_flag;
  END IF;

  SELECT c.relrowsecurity
  INTO rel_rls
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'admin_users';
  IF rel_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'admin_users must have row security enabled';
  END IF;

  SELECT c.relrowsecurity INTO rel_rls
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'audit_log';
  IF rel_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'audit_log must have row security enabled';
  END IF;

  SELECT c.relrowsecurity INTO rel_rls
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'property_change_proposals';
  IF rel_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'property_change_proposals must have row security enabled';
  END IF;

  IF has_table_privilege('anon', 'public.admin_users', 'SELECT')
     OR has_table_privilege('anon', 'public.admin_users', 'INSERT')
     OR has_table_privilege('anon', 'public.audit_log', 'SELECT')
     OR has_table_privilege('anon', 'public.property_change_proposals', 'SELECT')
     OR has_table_privilege('authenticated', 'public.admin_users', 'INSERT')
     OR has_table_privilege('authenticated', 'public.admin_users', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.admin_users', 'DELETE')
     OR has_table_privilege('authenticated', 'public.audit_log', 'INSERT')
     OR has_table_privilege('authenticated', 'public.audit_log', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.audit_log', 'DELETE')
     OR has_table_privilege('authenticated', 'public.property_change_proposals', 'INSERT')
     OR has_table_privilege('service_role', 'public.admin_users', 'INSERT')
     OR has_table_privilege('service_role', 'public.admin_users', 'UPDATE')
     OR has_table_privilege('service_role', 'public.admin_users', 'DELETE')
     OR has_table_privilege('service_role', 'public.audit_log', 'INSERT')
     OR has_table_privilege('service_role', 'public.audit_log', 'UPDATE')
     OR has_table_privilege('service_role', 'public.audit_log', 'DELETE')
     OR has_table_privilege('service_role', 'public.property_change_proposals', 'INSERT')
     OR has_table_privilege('service_role', 'public.property_change_proposals', 'UPDATE')
     OR has_table_privilege('service_role', 'public.property_change_proposals', 'DELETE')
  THEN
    RAISE EXCEPTION 'anon, authenticated, or service_role has a write grant, or anon can read the new tables';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.admin_users', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.audit_log', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.property_change_proposals', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.audit_log', 'SELECT')
     OR NOT has_function_privilege('authenticated', 'public.is_admin()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.approve_property(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.approve_property(uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.approve_property(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.is_admin()', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'admin read or execute grants do not match migration 010';
  END IF;

  IF to_regclass('auth.users') IS NOT NULL THEN
    EXECUTE 'SELECT id FROM auth.users LIMIT 1' INTO admin_id;
    IF admin_id IS NULL THEN
      RAISE EXCEPTION 'auth.users has no rows; create one user, then run this script again';
    END IF;
  ELSE
    admin_id := gen_random_uuid();
  END IF;
  other_id := gen_random_uuid();

  INSERT INTO admin_users (user_id, email)
  VALUES (admin_id, 'verify-010-' || admin_id || '@example.com');

  -- Break-glass: the owner may publish, and that does not count as a review.
  INSERT INTO properties (
    lawyer_email, law_firm, address, city, property_type, status, min_price
  ) VALUES (
    'owner@example.com',
    'Verify Law',
    'Owner street ' || gen_random_uuid(),
    'תל אביב-יפו',
    'apartment',
    'active',
    100
  )
  RETURNING id INTO legacy_id;

  IF EXISTS (
    SELECT 1
    FROM properties AS listing
    WHERE listing.id = legacy_id
      AND (
        listing.status <> 'active'
        OR listing.reviewed_at IS NOT NULL
        OR listing.legacy_unreviewed
      )
  ) THEN
    RAISE EXCEPTION 'owner insert of an active listing was reviewed or blocked';
  END IF;

  -- Simulate the one-time backfill. Rows inserted after 010 are not flagged.
  UPDATE properties
  SET legacy_unreviewed = true
  WHERE id = legacy_id;

  BEGIN
    EXECUTE 'SET LOCAL ROLE service_role';
    INSERT INTO properties (
      lawyer_email, law_firm, address, city, property_type, status
    ) VALUES (
      'svc@example.com',
      'Verify Law',
      'Service active ' || gen_random_uuid(),
      'חיפה',
      'apartment',
      'active'
    );
    RAISE EXCEPTION 'service_role insert of status active was allowed';
  EXCEPTION
    WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE '%approve_property%' THEN
        RAISE EXCEPTION 'service_role activation failed for the wrong reason: %', SQLERRM;
      END IF;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE service_role';
    INSERT INTO properties (
      lawyer_email, law_firm, address, city, property_type, status
    ) VALUES (
      'svc-new@example.com',
      'Verify Law',
      'Service new ' || gen_random_uuid(),
      'חיפה',
      'apartment',
      'new'
    );
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE service_role';
    UPDATE properties
    SET status = 'new', is_archived = true, min_price = 99
    WHERE id = legacy_id;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  IF EXISTS (
    SELECT 1
    FROM properties AS listing
    WHERE listing.id = legacy_id
      AND (
        listing.status <> 'active'
        OR listing.is_archived
        OR listing.min_price IS DISTINCT FROM 99
        OR listing.reviewed_at IS NOT NULL
      )
  ) THEN
    RAISE EXCEPTION 'legacy ingestion changed status or archive flags, or dropped the price edit';
  END IF;

  SELECT count(*) INTO proposal_count
  FROM property_change_proposals
  WHERE property_id = legacy_id
    AND status = 'pending'
    AND reason = 'legacy_status'
    AND proposed ->> 'status' = 'new';
  IF proposal_count <> 1 THEN
    RAISE EXCEPTION 'expected one pending legacy_status proposal, found %', proposal_count;
  END IF;

  INSERT INTO properties (
    lawyer_email, law_firm, address, city, property_type, status, min_price
  ) VALUES (
    'draft@example.com',
    'Verify Law',
    'Draft street ' || gen_random_uuid(),
    'ירושלים',
    'apartment',
    'new',
    50
  )
  RETURNING id INTO draft_id;

  BEGIN
    EXECUTE 'SET LOCAL ROLE service_role';
    UPDATE properties SET status = 'active' WHERE id = draft_id;
    RAISE EXCEPTION 'service_role update to active was allowed';
  EXCEPTION
    WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE '%approve_property%' THEN
        RAISE EXCEPTION 'service_role update failed for the wrong reason: %', SQLERRM;
      END IF;
  END;

  PERFORM set_config('request.jwt.claim.sub', other_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', other_id, 'role', 'authenticated')::text,
    true
  );

  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM approve_property(draft_id);
    RAISE EXCEPTION 'non-admin approve_property was allowed';
  EXCEPTION
    WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE '%requires an admin%' THEN
        RAISE EXCEPTION 'non-admin approval failed for the wrong reason: %', SQLERRM;
      END IF;
  END;

  PERFORM set_config('request.jwt.claim.sub', admin_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', admin_id, 'role', 'authenticated')::text,
    true
  );

  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    reviewed_id := approve_property(draft_id);
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  IF reviewed_id IS DISTINCT FROM draft_id THEN
    RAISE EXCEPTION 'approve_property returned % for %', reviewed_id, draft_id;
  END IF;

  SELECT
    listing.status = 'active',
    listing.reviewed_at,
    listing.reviewed_by,
    listing.legacy_unreviewed
  INTO approved, stamp_at, stamp_by, still_legacy
  FROM properties AS listing
  WHERE listing.id = draft_id;

  IF approved IS DISTINCT FROM true
     OR stamp_at IS NULL
     OR stamp_by IS DISTINCT FROM admin_id
     OR still_legacy
  THEN
    RAISE EXCEPTION 'approval did not stamp the review columns or clear legacy_unreviewed';
  END IF;

  -- Approve the legacy row too, so a later ingestion cannot refresh it in place.
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM approve_property(legacy_id);
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  SELECT listing.min_price, listing.reviewed_at, listing.reviewed_by
  INTO price, stamp_at, stamp_by
  FROM properties AS listing
  WHERE listing.id = legacy_id;

  IF stamp_by IS DISTINCT FROM admin_id OR stamp_at IS NULL THEN
    RAISE EXCEPTION 'legacy approval did not stamp the reviewer';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);

  BEGIN
    EXECUTE 'SET LOCAL ROLE service_role';
    UPDATE properties
    SET status = 'new',
        min_price = 1,
        reviewed_at = NULL,
        reviewed_by = NULL,
        legacy_unreviewed = true
    WHERE id = legacy_id;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  IF EXISTS (
    SELECT 1
    FROM properties AS listing
    WHERE listing.id = legacy_id
      AND (
        listing.status <> 'active'
        OR listing.min_price IS DISTINCT FROM price
        OR listing.reviewed_at IS DISTINCT FROM stamp_at
        OR listing.reviewed_by IS DISTINCT FROM stamp_by
        OR listing.legacy_unreviewed
      )
  ) THEN
    RAISE EXCEPTION 'service_role upsert changed a reviewed listing';
  END IF;

  SELECT count(*) INTO proposal_count
  FROM property_change_proposals
  WHERE property_id = legacy_id
    AND status = 'pending'
    AND reason = 'reviewed_locked'
    AND proposed ->> 'status' = 'new'
    AND (proposed ->> 'min_price')::numeric = 1;
  IF proposal_count <> 1 THEN
    RAISE EXCEPTION 'expected the reviewed upsert to become one pending proposal, found %', proposal_count;
  END IF;

  SELECT count(*) INTO pending_count
  FROM property_change_proposals
  WHERE property_id = legacy_id
    AND status = 'pending';
  IF pending_count <> 1 THEN
    RAISE EXCEPTION 'expected the legacy proposal to be superseded, found % pending', pending_count;
  END IF;

  BEGIN
    EXECUTE 'SET LOCAL ROLE service_role';
    UPDATE properties
    SET min_price = 2
    WHERE id = legacy_id;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  SELECT count(*) INTO pending_count
  FROM property_change_proposals
  WHERE property_id = legacy_id AND status = 'pending';
  SELECT count(*) INTO proposal_count
  FROM property_change_proposals
  WHERE property_id = legacy_id AND status = 'superseded';
  IF pending_count <> 1 OR proposal_count < 1 THEN
    RAISE EXCEPTION 'a later ingestion did not supersede the previous pending proposal';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM properties AS listing
    WHERE listing.id = legacy_id
      AND listing.min_price IS DISTINCT FROM price
  ) THEN
    RAISE EXCEPTION 'the second ingestion wrote min_price onto the reviewed row';
  END IF;

  BEGIN
    PERFORM record_property_change_proposal(
      legacy_id,
      '{"status": "new"}'::jsonb,
      '{"status": "active"}'::jsonb,
      'reviewed_locked'
    );
    RAISE EXCEPTION 'direct proposal insert was allowed';
  EXCEPTION
    WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE '%properties trigger%' THEN
        RAISE EXCEPTION 'direct proposal insert failed for the wrong reason: %', SQLERRM;
      END IF;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM 1 FROM audit_log;
    RAISE EXCEPTION 'anon read audit_log';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', other_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', other_id, 'role', 'authenticated')::text,
    true
  );

  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*) INTO visible_count FROM audit_log;
    SELECT count(*) INTO audit_count FROM admin_users;
    SELECT count(*) INTO proposal_count FROM property_change_proposals;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  IF visible_count <> 0 OR audit_count <> 0 OR proposal_count <> 0 THEN
    RAISE EXCEPTION 'a non-admin authenticated user can read admin tables (% / % / %)',
      visible_count, audit_count, proposal_count;
  END IF;

  PERFORM set_config('request.jwt.claim.sub', admin_id::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', admin_id, 'role', 'authenticated')::text,
    true
  );

  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*) INTO visible_count FROM audit_log;
    SELECT count(*) INTO audit_count FROM admin_users;
    SELECT count(*) INTO proposal_count FROM property_change_proposals;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  IF visible_count = 0 OR audit_count = 0 OR proposal_count = 0 THEN
    RAISE EXCEPTION 'an admin cannot read audit_log, admin_users, or proposals';
  END IF;

  SELECT count(*) INTO audit_count
  FROM audit_log
  WHERE table_name = 'properties'
    AND row_id = draft_id
    AND action = 'status_change'
    AND actor = admin_id;
  IF audit_count < 1 THEN
    RAISE EXCEPTION 'approval did not write a status_change audit row for the admin';
  END IF;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    SELECT count(*) INTO visible_count
    FROM properties_with_days_left
    WHERE id = legacy_id AND status = 'active' AND NOT is_archived;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'anon can no longer read the active reviewed listing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'properties_with_days_left'
      AND column_name IN ('reviewed_by', 'reviewed_at', 'legacy_unreviewed')
  ) THEN
    RAISE EXCEPTION 'properties_with_days_left exposes review columns';
  END IF;

  IF has_column_privilege('anon', 'public.properties', 'reviewed_by', 'SELECT')
     OR has_column_privilege('anon', 'public.properties', 'reviewed_at', 'SELECT')
     OR has_column_privilege('anon', 'public.properties', 'legacy_unreviewed', 'SELECT')
     OR has_column_privilege('authenticated', 'public.properties', 'reviewed_by', 'SELECT')
  THEN
    RAISE EXCEPTION 'anon or authenticated can select a review column';
  END IF;

  IF NOT has_column_privilege('anon', 'public.properties', 'id', 'SELECT')
     OR NOT has_column_privilege('anon', 'public.properties', 'status', 'SELECT')
     OR NOT has_table_privilege('anon', 'public.properties_with_days_left', 'SELECT')
     OR has_table_privilege('anon', 'public.properties_with_days_left', 'INSERT')
     OR has_table_privilege('anon', 'public.properties_with_days_left', 'UPDATE')
     OR has_table_privilege('anon', 'public.properties_with_days_left', 'DELETE')
  THEN
    RAISE EXCEPTION 'anon listing grants are no longer select-only';
  END IF;

  IF NOT has_column_privilege('service_role', 'public.properties', 'reviewed_by', 'SELECT') THEN
    RAISE EXCEPTION 'service_role lost select on reviewed_by';
  END IF;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM reviewed_by FROM properties WHERE id = legacy_id;
    RAISE EXCEPTION 'anon read properties.reviewed_by';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM reviewed_by FROM properties_with_days_left WHERE id = legacy_id;
    RAISE EXCEPTION 'anon read reviewed_by from properties_with_days_left';
  EXCEPTION
    WHEN undefined_column OR insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM 1 FROM property_change_proposals;
    RAISE EXCEPTION 'anon read property_change_proposals';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  UPDATE properties
  SET is_archived = true, archived_at = now()
  WHERE id = draft_id;

  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM approve_property(draft_id);
    RAISE EXCEPTION 'archived listing was approved';
  EXCEPTION
    WHEN SQLSTATE 'P0002' THEN
      NULL;
  END;
END
$verify$;

ROLLBACK;
