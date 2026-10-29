-- Checks migration 012. Opens a transaction and rolls it back, so a full run
-- leaves no rows behind. Run as the migration owner, after 012 is applied.
-- Do not delete the final ROLLBACK.
--
--   psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f db/verify_012_property_documents.sql
--
-- On Supabase, if auth.users exists it must already contain the user you want
-- to treat as the admin. This script does not create auth users.

BEGIN;

DO $verify$
DECLARE
  admin_id uuid;
  other_id uuid;
  active_id uuid;
  pending_id uuid;
  published_id uuid;
  draft_id uuid;
  admin_doc_id uuid;
  visible_count integer;
  audit_count integer;
  bucket_public boolean;
  anon_policy_count integer;
  rel_rls boolean;
  reloptions text[];
  path text;
  view_columns text[];
BEGIN
  IF to_regclass('public.property_documents') IS NULL
     OR to_regclass('public.property_documents_public') IS NULL
     OR to_regprocedure('public.property_document_publishable_path(uuid)') IS NULL
     OR to_regprocedure('public.is_admin()') IS NULL
     OR to_regclass('public.audit_log') IS NULL
  THEN
    RAISE EXCEPTION 'migration 012 objects are missing';
  END IF;

  SELECT c.relrowsecurity
  INTO rel_rls
  FROM pg_class AS c
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'property_documents';
  IF rel_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'property_documents must have row security enabled';
  END IF;

  IF has_table_privilege('anon', 'public.property_documents', 'SELECT')
     OR has_table_privilege('anon', 'public.property_documents', 'INSERT')
     OR has_table_privilege('anon', 'public.property_documents', 'UPDATE')
     OR has_table_privilege('anon', 'public.property_documents', 'DELETE')
     OR NOT has_table_privilege('anon', 'public.property_documents_public', 'SELECT')
     OR has_table_privilege('anon', 'public.property_documents_public', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.property_documents', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.property_documents', 'INSERT')
     OR has_function_privilege('anon', 'public.property_document_publishable_path(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.property_document_publishable_path(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.property_document_publishable_path(uuid)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'property document grants do not match migration 012';
  END IF;

  SELECT COALESCE(array_agg(column_name ORDER BY column_name), ARRAY[]::text[])
  INTO view_columns
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'property_documents_public';

  IF view_columns <> ARRAY[
    'approved_at',
    'approved_for_publish',
    'created_at',
    'doc_type',
    'document_date',
    'file_name',
    'id',
    'law_firm',
    'mime_type',
    'property_id',
    'received_at',
    'size_bytes'
  ]::text[] THEN
    RAISE EXCEPTION 'property_documents_public columns are %', view_columns;
  END IF;

  SELECT c.reloptions
  INTO reloptions
  FROM pg_class AS c
  WHERE c.oid = 'public.property_documents_public'::regclass;
  IF NOT ('security_barrier=true' = ANY (reloptions))
     OR 'security_invoker=true' = ANY (reloptions)
  THEN
    RAISE EXCEPTION 'property_documents_public reloptions are %', reloptions;
  END IF;

  SELECT count(*)
  INTO anon_policy_count
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname LIKE 'property_documents_%'
    AND roles::text ILIKE '%anon%';
  IF anon_policy_count <> 0 THEN
    RAISE EXCEPTION 'anon has a property-documents storage policy';
  END IF;

  IF to_regclass('storage.buckets') IS NOT NULL THEN
    SELECT public
    INTO bucket_public
    FROM storage.buckets
    WHERE id = 'property-documents';
    IF bucket_public IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'property-documents bucket is missing or public (public=%)', bucket_public;
    END IF;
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
  VALUES (admin_id, 'verify-012-' || admin_id || '@example.com');

  INSERT INTO properties (lawyer_email, law_firm, address, city, property_type, status)
  VALUES (
    'verify-012-active@example.com',
    'Verify Law',
    'Docs active ' || gen_random_uuid(),
    'תל אביב-יפו',
    'apartment',
    'active'
  )
  RETURNING id INTO active_id;

  INSERT INTO properties (lawyer_email, law_firm, address, city, property_type, status)
  VALUES (
    'verify-012-pending@example.com',
    'Verify Law',
    'Docs pending ' || gen_random_uuid(),
    'חיפה',
    'apartment',
    'new'
  )
  RETURNING id INTO pending_id;

  INSERT INTO property_documents (
    property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256,
    source_email_from, source_email_subject, law_firm, document_date,
    approved_for_publish, approved_at, approved_by
  ) VALUES (
    active_id,
    'appraisal',
    'public.pdf',
    'properties/' || active_id::text || '/dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd-public.pdf',
    'application/pdf',
    120,
    'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
    'hidden-public@example.com',
    'do not publish',
    'Public Firm',
    DATE '2026-03-01',
    true,
    clock_timestamp(),
    admin_id
  )
  RETURNING id INTO published_id;

  INSERT INTO property_documents (
    property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256, source_email_from
  ) VALUES (
    active_id,
    'other',
    'draft.pdf',
    'properties/' || active_id::text || '/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-draft.pdf',
    'application/pdf',
    80,
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'hidden-draft@example.com'
  )
  RETURNING id INTO draft_id;

  SELECT count(*)
  INTO audit_count
  FROM audit_log
  WHERE table_name = 'property_documents'
    AND row_id = published_id
    AND action = 'insert'
    AND new ? 'storage_path'
    AND NOT (new ? 'extracted_text')
    AND (new ->> 'extracted_text_present') = 'false'
    AND new ->> 'source_email_from' = 'hidden-public@example.com';
  IF audit_count <> 1 THEN
    RAISE EXCEPTION 'expected one property_documents audit insert, found %', audit_count;
  END IF;

  SELECT property_document_publishable_path(published_id) INTO path;
  IF path IS DISTINCT FROM
    'properties/' || active_id::text || '/dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd-public.pdf'
  THEN
    RAISE EXCEPTION 'publishable path for the approved document is %', path;
  END IF;
  IF property_document_publishable_path(draft_id) IS NOT NULL THEN
    RAISE EXCEPTION 'draft document returned a storage path';
  END IF;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    SELECT count(*) INTO visible_count FROM property_documents_public;
    IF visible_count <> 1 THEN
      RAISE EXCEPTION 'anon saw % public documents, expected 1', visible_count;
    END IF;
    PERFORM file_name, law_firm FROM property_documents_public WHERE id = published_id;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM id FROM property_documents;
    RAISE EXCEPTION 'anon read property_documents';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM storage_path FROM property_documents_public;
    RAISE EXCEPTION 'anon read storage_path from the public view';
  EXCEPTION
    WHEN undefined_column THEN
      NULL;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM property_document_publishable_path(published_id);
    RAISE EXCEPTION 'anon executed property_document_publishable_path';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE service_role';
    IF property_document_publishable_path(draft_id) IS NOT NULL THEN
      RAISE EXCEPTION 'service_role publishable path leaked a draft';
    END IF;
    IF property_document_publishable_path(published_id) IS NULL THEN
      RAISE EXCEPTION 'service_role could not read the approved path';
    END IF;
    PERFORM 1 FROM property_documents WHERE id = draft_id;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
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
    INSERT INTO property_documents (
      property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256
    ) VALUES (
      pending_id,
      'other',
      'nope.pdf',
      'properties/' || pending_id::text || '/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-nope.pdf',
      'application/pdf',
      10,
      'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
    );
    RAISE EXCEPTION 'non-admin insert of property_documents was allowed';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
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
    INSERT INTO property_documents (
      property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256,
      approved_for_publish, approved_at, approved_by
    ) VALUES (
      active_id,
      'rights_calc',
      'admin.pdf',
      'properties/' || active_id::text || '/cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc-admin.pdf',
      'application/pdf',
      40,
      'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
      true,
      clock_timestamp(),
      admin_id
    )
    RETURNING id INTO admin_doc_id;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  IF admin_doc_id IS NULL THEN
    RAISE EXCEPTION 'admin insert did not return an id';
  END IF;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    SELECT count(*) INTO visible_count FROM property_documents_public WHERE id = admin_doc_id;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'anon could not read the admin-approved document';
  END IF;
END
$verify$;

ROLLBACK;
