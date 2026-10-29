-- Checks migration 014. Opens a transaction and rolls it back, so a full run
-- leaves no rows behind. Run as the migration owner, after 014 is applied.
-- Do not delete the final ROLLBACK.
--
--   psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f db/verify_014_outreach_tracking.sql
--
-- Not part of npm test. test/schema.test.ts covers the same rules when the
-- suite runs against TEST_DATABASE_URL.

BEGIN;

DO $verify$
DECLARE
  v_property_id uuid := '01400000-0000-4000-8000-000000000014';
  reviewer_id uuid := '01400000-0000-4000-8000-0000000000aa';
  v_column_name text;
  privilege text;
  rel_rls boolean;
  rel_forced boolean;
  definer boolean;
  trigger_def text;
  fk_delete "char";
  policy_count integer;
  public_policy boolean;
  price_same boolean;
  sent_same boolean;
  replied_same boolean;
  status text;
  reply_count integer;
  has_documents boolean;
  updated_same boolean;
  published_updated_at timestamptz;
  visible_count integer;
  audits_before integer;
  proposal_count integer;
  proposal_has_price boolean;
  proposal_has_outreach boolean;
  summary text;
  not_receiver boolean;
  audit_count integer;
BEGIN
  IF to_regclass('public.property_outreach_log') IS NULL
     OR to_regprocedure('public.property_outreach_log_apply()') IS NULL
  THEN
    RAISE EXCEPTION 'migration 014 objects are missing';
  END IF;

  PERFORM 1
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'properties'
    AND column_name = 'outreach_status'
    AND is_nullable = 'NO'
    AND column_default LIKE '%not_sent%';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'outreach_status is missing its not_sent default';
  END IF;

  PERFORM 1
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'properties'
    AND column_name = 'outreach_reply_count'
    AND is_nullable = 'NO'
    AND column_default LIKE '%0%';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'outreach_reply_count is missing its zero default';
  END IF;

  PERFORM 1
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'properties'
    AND column_name = 'not_receivership'
    AND is_nullable = 'NO'
    AND column_default LIKE '%false%';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_receivership is missing its false default';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'properties_with_days_left'
      AND column_name IN (
        'outreach_status',
        'outreach_sent_at',
        'outreach_replied_at',
        'outreach_reply_has_documents',
        'outreach_reply_summary',
        'outreach_reply_count',
        'not_receivership'
      )
  ) THEN
    RAISE EXCEPTION 'properties_with_days_left exposes outreach columns';
  END IF;

  FOREACH v_column_name IN ARRAY ARRAY[
    'outreach_status',
    'outreach_sent_at',
    'outreach_replied_at',
    'outreach_reply_has_documents',
    'outreach_reply_summary',
    'outreach_reply_count',
    'not_receivership'
  ]
  LOOP
    IF has_column_privilege('anon', 'public.properties', v_column_name, 'SELECT')
       OR has_column_privilege('authenticated', 'public.properties', v_column_name, 'SELECT')
    THEN
      RAISE EXCEPTION 'anon or authenticated can select properties.%', v_column_name;
    END IF;
    IF NOT has_column_privilege('service_role', 'public.properties', v_column_name, 'SELECT')
       OR NOT has_column_privilege('service_role', 'public.properties', v_column_name, 'UPDATE')
    THEN
      RAISE EXCEPTION 'service_role lost select or update on properties.%', v_column_name;
    END IF;
  END LOOP;

  IF NOT has_column_privilege('anon', 'public.properties', 'id', 'SELECT')
     OR NOT has_table_privilege('anon', 'public.properties_with_days_left', 'SELECT')
  THEN
    RAISE EXCEPTION 'anon listing grants were removed';
  END IF;

  FOREACH privilege IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']
  LOOP
    IF has_table_privilege('anon', 'public.property_outreach_log', privilege)
       OR has_table_privilege('authenticated', 'public.property_outreach_log', privilege)
    THEN
      RAISE EXCEPTION 'anon or authenticated has % on property_outreach_log', privilege;
    END IF;
    IF NOT has_table_privilege('service_role', 'public.property_outreach_log', privilege) THEN
      RAISE EXCEPTION 'service_role lacks % on property_outreach_log', privilege;
    END IF;
  END LOOP;

  SELECT c.relrowsecurity, c.relforcerowsecurity
  INTO rel_rls, rel_forced
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'property_outreach_log';
  IF rel_rls IS DISTINCT FROM true OR rel_forced IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'property_outreach_log row security must be enabled and not forced';
  END IF;

  SELECT count(*)
  INTO policy_count
  FROM pg_policy p
  JOIN pg_class c ON c.oid = p.polrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'property_outreach_log';
  IF policy_count <> 1 THEN
    RAISE EXCEPTION 'property_outreach_log should have one policy, found %', policy_count;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_policy p
    JOIN pg_class c ON c.oid = p.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_roles r ON r.oid = ANY (p.polroles)
    WHERE n.nspname = 'public'
      AND c.relname = 'property_outreach_log'
      AND r.rolname IN ('anon', 'authenticated', 'public')
  )
  OR EXISTS (
    SELECT 1
    FROM pg_policy p
    JOIN pg_class c ON c.oid = p.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'property_outreach_log'
      AND cardinality(p.polroles) = 0
  )
  INTO public_policy;
  IF public_policy THEN
    RAISE EXCEPTION 'property_outreach_log policy is open to anon, authenticated, or public';
  END IF;

  SELECT p.prosecdef
  INTO definer
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'property_outreach_log_apply';
  IF definer IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'property_outreach_log_apply() must be SECURITY INVOKER';
  END IF;

  SELECT pg_get_triggerdef(t.oid)
  INTO trigger_def
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'property_outreach_log'
    AND t.tgname = 'property_outreach_log_apply'
    AND NOT t.tgisinternal;
  IF trigger_def IS NULL OR trigger_def NOT LIKE '%AFTER INSERT%' THEN
    RAISE EXCEPTION 'property_outreach_log_apply trigger must be AFTER INSERT';
  END IF;

  SELECT c.confdeltype
  INTO fk_delete
  FROM pg_constraint c
  JOIN pg_class rel ON rel.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = rel.relnamespace
  WHERE n.nspname = 'public'
    AND rel.relname = 'property_outreach_log'
    AND c.contype = 'f';
  IF fk_delete IS DISTINCT FROM 'c' THEN
    RAISE EXCEPTION 'property_outreach_log.property_id must ON DELETE CASCADE';
  END IF;

  INSERT INTO properties (
    id, lawyer_email, law_firm, address, city, property_type, status, min_price
  ) VALUES (
    v_property_id,
    'lawyer@example.com',
    'Example Law',
    'Outreach verify 1',
    'חיפה',
    'apartment',
    'active',
    100
  );

  UPDATE properties
  SET reviewed_at = clock_timestamp(), reviewed_by = reviewer_id
  WHERE id = v_property_id;

  SELECT updated_at
  INTO published_updated_at
  FROM properties
  WHERE id = v_property_id;

  SELECT count(*)
  INTO audits_before
  FROM audit_log
  WHERE row_id = v_property_id
    AND action = 'update';

  BEGIN
    UPDATE properties SET outreach_status = 'opened' WHERE id = v_property_id;
    RAISE EXCEPTION 'bad outreach_status was accepted';
  EXCEPTION
    WHEN check_violation THEN
      NULL;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM outreach_status FROM properties WHERE id = v_property_id;
    RAISE EXCEPTION 'anon read properties.outreach_status';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM 1 FROM property_outreach_log;
    RAISE EXCEPTION 'anon read property_outreach_log';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM outreach_status FROM properties_with_days_left WHERE id = v_property_id;
    RAISE EXCEPTION 'anon read outreach_status from the public view';
  EXCEPTION
    WHEN undefined_column OR insufficient_privilege THEN
      NULL;
  END;

  EXECUTE 'SET LOCAL ROLE service_role';

  INSERT INTO property_outreach_log (
    property_id, direction, sent_at, counterpart_email, subject, has_attachments, attachment_count
  ) VALUES (
    v_property_id, 'out', '2026-10-01T09:00:00Z', 'dana@levi-law.example', 'first', false, 0
  );

  INSERT INTO property_outreach_log (
    property_id, direction, sent_at, counterpart_email, subject, has_attachments, attachment_count
  ) VALUES (
    v_property_id, 'out', '2026-10-02T09:00:00Z', 'dana@levi-law.example', 'second', false, 0
  );

  SELECT
    p.outreach_status,
    p.outreach_sent_at = '2026-10-02T09:00:00Z'::timestamptz,
    p.outreach_reply_count,
    p.min_price = 100
  INTO status, sent_same, reply_count, price_same
  FROM properties p
  WHERE p.id = v_property_id;
  IF status IS DISTINCT FROM 'sent' OR sent_same IS DISTINCT FROM true
     OR reply_count IS DISTINCT FROM 0 OR price_same IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'outbound log did not set sent (status %, sent_same %, count %, price %)',
      status, sent_same, reply_count, price_same;
  END IF;

  SELECT count(*)
  INTO proposal_count
  FROM property_change_proposals
  WHERE property_change_proposals.property_id = v_property_id;
  IF proposal_count <> 0 THEN
    RAISE EXCEPTION 'outreach-only write on a reviewed listing created a proposal';
  END IF;

  INSERT INTO property_outreach_log (
    property_id, direction, sent_at, counterpart_email, has_attachments, attachment_count
  ) VALUES (
    v_property_id, 'in', '2026-10-03T09:00:00Z', 'dana@levi-law.example', true, 2
  );

  INSERT INTO property_outreach_log (
    property_id, direction, sent_at, counterpart_email, has_attachments, attachment_count
  ) VALUES (
    v_property_id, 'in', '2026-10-04T09:00:00Z', 'dana@levi-law.example', false, 0
  );

  INSERT INTO property_outreach_log (
    property_id, direction, sent_at, counterpart_email, has_attachments, attachment_count
  ) VALUES (
    v_property_id, 'out', '2026-10-05T09:00:00Z', 'dana@levi-law.example', false, 0
  );

  SELECT
    p.outreach_status,
    p.outreach_sent_at = '2026-10-02T09:00:00Z'::timestamptz,
    p.outreach_replied_at = '2026-10-04T09:00:00Z'::timestamptz,
    p.outreach_reply_count,
    p.outreach_reply_has_documents,
    p.min_price = 100,
    p.updated_at = published_updated_at
  INTO status, sent_same, replied_same, reply_count, has_documents, price_same, updated_same
  FROM properties p
  WHERE p.id = v_property_id;
  IF status IS DISTINCT FROM 'replied'
     OR sent_same IS DISTINCT FROM true
     OR replied_same IS DISTINCT FROM true
     OR reply_count IS DISTINCT FROM 2
     OR has_documents IS DISTINCT FROM true
     OR price_same IS DISTINCT FROM true
     OR updated_same IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION
      'inbound log did not stick on a reviewed listing (status %, sent %, replied %, count %, docs %, price %, updated %)',
      status, sent_same, replied_same, reply_count, has_documents, price_same, updated_same;
  END IF;

  UPDATE properties
  SET
    min_price = 999,
    outreach_reply_summary = 'מכירה רגילה',
    not_receivership = true
  WHERE id = v_property_id;

  SELECT
    p.min_price = 100,
    p.outreach_reply_summary,
    p.not_receivership,
    p.outreach_status
  INTO price_same, summary, not_receiver, status
  FROM properties p
  WHERE p.id = v_property_id;
  IF price_same IS DISTINCT FROM true
     OR summary IS DISTINCT FROM 'מכירה רגילה'
     OR not_receiver IS DISTINCT FROM true
     OR status IS DISTINCT FROM 'replied'
  THEN
    RAISE EXCEPTION 'reviewed guard pinned outreach or published a price change';
  END IF;

  SELECT
    count(*),
    bool_or(jsonb_exists(proposed, 'min_price')),
    bool_or(
      jsonb_exists(proposed, 'outreach_reply_summary')
      OR jsonb_exists(proposed, 'not_receivership')
    )
  INTO proposal_count, proposal_has_price, proposal_has_outreach
  FROM property_change_proposals
  WHERE property_change_proposals.property_id = v_property_id
    AND property_change_proposals.status = 'pending';
  IF proposal_count <> 1
     OR proposal_has_price IS DISTINCT FROM true
     OR proposal_has_outreach IS DISTINCT FROM false
  THEN
    RAISE EXCEPTION 'proposal should contain min_price only (count %, price %, outreach %)',
      proposal_count, proposal_has_price, proposal_has_outreach;
  END IF;

  SELECT count(*)
  INTO audit_count
  FROM audit_log
  WHERE row_id = v_property_id
    AND action = 'update';
  IF audit_count <= audits_before THEN
    RAISE EXCEPTION 'audit trigger blocked or skipped the outreach update';
  END IF;

  EXECUTE 'RESET ROLE';

  EXECUTE 'SET LOCAL ROLE anon';
  SELECT count(*)
  INTO visible_count
  FROM properties_with_days_left
  WHERE id = v_property_id
    AND properties_with_days_left.status = 'active'
    AND NOT is_archived;
  EXECUTE 'RESET ROLE';
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'anon can no longer read the active listing';
  END IF;
END
$verify$;

ROLLBACK;
