-- Checks migration 017. Opens a transaction and rolls it back, so a full run
-- leaves no rows behind. Run as the migration owner, after 017 is applied.
-- Do not delete the final ROLLBACK.
--
--   psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f db/verify_017_property_photos.sql
--
-- On Supabase, if auth.users exists it must already contain the user you want
-- to treat as the admin. This script does not create auth users.

BEGIN;

DO $verify$
DECLARE
  admin_id uuid;
  prop_id uuid;
  doc_id uuid;
  photo_id uuid;
  owner_photo_id uuid;
  photo_sha text := repeat('e', 64);
  owner_sha text := repeat('f', 64);
  path text;
  via text;
  visible_count integer;
  bucket_public boolean;
  anon_policy_count integer;
  rel_rls boolean;
  reloptions text[];
  view_columns text[];
  uploaded boolean := false;
BEGIN
  IF to_regclass('public.property_photo_candidates') IS NULL
     OR to_regclass('public.property_document_photo_scans') IS NULL
     OR to_regclass('public.property_photos_public') IS NULL
     OR to_regprocedure('public.approve_property_photo(uuid, boolean, integer, text)') IS NULL
     OR to_regprocedure('public.reject_property_photo(uuid, text, text)') IS NULL
     OR to_regprocedure('public.mark_property_photo_published(uuid)') IS NULL
     OR to_regprocedure('public.set_property_cover_photo(uuid, text)') IS NULL
  THEN
    RAISE EXCEPTION 'migration 017 objects are missing';
  END IF;

  -- 016 objects are still there.
  IF to_regprocedure('public.properties_guard_publication()') IS NULL
     OR to_regclass('public.properties_with_days_left') IS NULL
     OR to_regclass('public.property_documents_public') IS NULL
  THEN
    RAISE EXCEPTION 'an object from 012 or 016 is missing';
  END IF;

  FOR rel_rls IN
    SELECT relrowsecurity FROM pg_class
    WHERE oid IN ('public.property_photo_candidates'::regclass, 'public.property_document_photo_scans'::regclass)
  LOOP
    IF NOT rel_rls THEN
      RAISE EXCEPTION 'photo tables must have row security enabled';
    END IF;
  END LOOP;

  IF has_table_privilege('anon', 'public.property_photo_candidates', 'SELECT')
     OR has_table_privilege('anon', 'public.property_document_photo_scans', 'SELECT')
     OR has_table_privilege('service_role', 'public.property_photo_candidates', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.property_photo_candidates', 'INSERT')
     OR NOT has_table_privilege('anon', 'public.property_photos_public', 'SELECT')
     OR has_function_privilege('anon', 'public.approve_property_photo(uuid, boolean, integer, text)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.approve_property_photo(uuid, boolean, integer, text)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.reject_property_photo(uuid, text, text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.approve_property_photo(uuid, boolean, integer, text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.mark_property_photo_published(uuid)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'property photo grants do not match migration 017';
  END IF;

  SELECT array_agg(column_name::text ORDER BY column_name) INTO view_columns
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'property_photos_public';
  IF view_columns IS DISTINCT FROM ARRAY[
    'classification', 'height', 'id', 'is_cover', 'property_id', 'public_path',
    'published_at', 'sort_order', 'subject', 'width'
  ]::text[] THEN
    RAISE EXCEPTION 'property_photos_public columns are %', view_columns;
  END IF;

  SELECT c.reloptions INTO reloptions FROM pg_class AS c WHERE c.oid = 'public.property_photos_public'::regclass;
  IF NOT (reloptions @> ARRAY['security_barrier=true', 'security_invoker=false']) THEN
    RAISE EXCEPTION 'property_photos_public reloptions are %', reloptions;
  END IF;

  IF to_regclass('storage.buckets') IS NOT NULL THEN
    SELECT count(*) INTO anon_policy_count
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname LIKE 'property_photo_candidates_%'
      AND 'anon' = ANY (roles);
    IF anon_policy_count <> 0 THEN
      RAISE EXCEPTION 'anon has a property-photo-candidates storage policy';
    END IF;
    SELECT public INTO bucket_public FROM storage.buckets WHERE id = 'property-photo-candidates';
    IF bucket_public IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'property-photo-candidates bucket is missing or public (public=%)', bucket_public;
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
  INSERT INTO admin_users (user_id, email)
  VALUES (admin_id, 'verify-017-' || admin_id || '@example.com')
  ON CONFLICT DO NOTHING;

  INSERT INTO properties (lawyer_email, law_firm, address, city, property_type, status)
  VALUES ('verify-017@example.com', 'Verify Law', 'Photos ' || gen_random_uuid(), 'מודיעין', 'apartment', 'active')
  RETURNING id INTO prop_id;

  INSERT INTO property_documents (property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256)
  VALUES (
    prop_id, 'photo', 'whatsapp.jpg', 'properties/' || prop_id || '/' || repeat('d', 64) || '-whatsapp.jpg',
    'image/jpeg', 1000, repeat('d', 64)
  )
  RETURNING id INTO doc_id;

  BEGIN
    UPDATE property_documents
    SET approved_for_publish = true, approved_at = now(), approved_by = admin_id
    WHERE id = doc_id;
    RAISE EXCEPTION 'a raw image document was approved for publish';
  EXCEPTION
    WHEN check_violation THEN
      NULL;
  END;

  -- The script, as service_role, writes a scan and a pending candidate.
  BEGIN
    EXECUTE 'SET LOCAL ROLE service_role';
    INSERT INTO property_document_photo_scans (document_id, scanner_version, classifier, status, finished_at)
    VALUES (doc_id, 'verify', 'bobo-manual', 'done', now());
    INSERT INTO property_photo_candidates (
      property_id, source_document_id, source_kind, sha256, width, height, storage_path,
      classification, quality, classifier, scanner_version
    ) VALUES (
      prop_id, doc_id, 'direct_image', photo_sha, 1600, 1200,
      'properties/' || prop_id || '/' || photo_sha || '.jpg', 'facade', 'high', 'bobo-manual', 'verify'
    )
    RETURNING id INTO photo_id;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE service_role';
    UPDATE property_photo_candidates SET status = 'approved' WHERE id = photo_id;
    RAISE EXCEPTION 'service_role approved a photo';
  EXCEPTION
    WHEN insufficient_privilege THEN
      EXECUTE 'RESET ROLE';
  END;

  BEGIN
    EXECUTE 'SET LOCAL ROLE service_role';
    PERFORM approve_property_photo(photo_id);
    RAISE EXCEPTION 'service_role executed approve_property_photo';
  EXCEPTION
    WHEN insufficient_privilege THEN
      EXECUTE 'RESET ROLE';
  END;

  -- A logged-in user who is not an admin cannot approve.
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', gen_random_uuid())::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM approve_property_photo(photo_id);
    RAISE EXCEPTION 'a non-admin approved a photo';
  EXCEPTION
    WHEN insufficient_privilege THEN
      EXECUTE 'RESET ROLE';
  END;

  -- The admin approves.
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', admin_id)::text, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    path := approve_property_photo(photo_id);
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;
  PERFORM set_config('request.jwt.claims', '', true);
  IF path IS DISTINCT FROM 'properties/' || prop_id || '/' || photo_sha || '.jpg' THEN
    RAISE EXCEPTION 'approved public_path is %', path;
  END IF;
  SELECT decided_via INTO via FROM property_photo_candidates WHERE id = photo_id;
  IF via IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'admin approval recorded decided_via %', via;
  END IF;

  -- The owner (this session) can approve too.
  INSERT INTO property_photo_candidates (
    property_id, source_document_id, source_kind, sha256, width, height, storage_path,
    classification, quality, classifier, scanner_version
  ) VALUES (
    prop_id, doc_id, 'direct_image', owner_sha, 800, 600,
    'properties/' || prop_id || '/' || owner_sha || '.jpg', 'interior', 'medium', 'bobo-manual', 'verify'
  )
  RETURNING id INTO owner_photo_id;
  PERFORM approve_property_photo(owner_photo_id);
  SELECT decided_via INTO via FROM property_photo_candidates WHERE id = owner_photo_id;
  IF via IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'owner approval recorded decided_via %', via;
  END IF;

  -- Approved is not public until the file is uploaded and published.
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    SELECT count(*) INTO visible_count FROM property_photos_public WHERE property_photos_public.property_id = prop_id;
    EXECUTE 'RESET ROLE';
  EXCEPTION
    WHEN OTHERS THEN
      EXECUTE 'RESET ROLE';
      RAISE;
  END;
  IF visible_count <> 0 THEN
    RAISE EXCEPTION 'anon saw % unpublished photos', visible_count;
  END IF;

  IF to_regclass('storage.objects') IS NOT NULL THEN
    BEGIN
      INSERT INTO storage.objects (bucket_id, name) VALUES ('property-images', path);
      uploaded := true;
    EXCEPTION
      WHEN OTHERS THEN
        RAISE NOTICE 'could not add a test object to property-images (%); publish check skipped', SQLERRM;
    END;
  END IF;

  IF uploaded THEN
    PERFORM mark_property_photo_published(photo_id);
    BEGIN
      EXECUTE 'SET LOCAL ROLE anon';
      SELECT count(*) INTO visible_count
      FROM property_photos_public WHERE property_photos_public.property_id = prop_id;
      EXECUTE 'RESET ROLE';
    EXCEPTION
      WHEN OTHERS THEN
        EXECUTE 'RESET ROLE';
        RAISE;
    END;
    IF visible_count <> 1 THEN
      RAISE EXCEPTION 'anon saw % published photos, expected 1', visible_count;
    END IF;

    PERFORM reject_property_photo(photo_id, 'verify');
    BEGIN
      EXECUTE 'SET LOCAL ROLE anon';
      SELECT count(*) INTO visible_count
      FROM property_photos_public WHERE property_photos_public.property_id = prop_id;
      EXECUTE 'RESET ROLE';
    EXCEPTION
      WHEN OTHERS THEN
        EXECUTE 'RESET ROLE';
        RAISE;
    END;
    IF visible_count <> 0 THEN
      RAISE EXCEPTION 'a rejected photo is still public';
    END IF;
  END IF;

  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM 1 FROM property_photo_candidates;
    RAISE EXCEPTION 'anon read property_photo_candidates';
  EXCEPTION
    WHEN insufficient_privilege THEN
      EXECUTE 'RESET ROLE';
  END;

  RAISE NOTICE 'migration 017 checks passed';
END
$verify$;

ROLLBACK;
