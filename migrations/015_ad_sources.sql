-- Original advertisements, stored for internal review only.
--
-- Decision of 19/10/2026: the original ad (image or text) is kept so a reviewer
-- can check extracted fields against it. It is never shown on the public site.
--
-- Nothing here is readable by anon. The public catalog (properties and
-- properties_with_days_left) is unchanged.
--
-- Writes go through SECURITY DEFINER functions that check is_admin(), so every
-- write is attributed to the admin's JWT user id in audit_log. Rows are never
-- deleted: a document is archived and a property link is unlinked.

-- ---------------------------------------------------------------------------
-- Types and tables
-- ---------------------------------------------------------------------------

CREATE TYPE source_type AS ENUM (
  'newspaper_photo',
  'digital_newspaper',
  'web',
  'manual',
  'lawyer_email'
);

CREATE TABLE source_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type source_type NOT NULL,
  publication_name text,
  published_on date,
  page text,
  storage_path text,
  external_url text,
  sha256 text,
  mime_type text,
  byte_size integer,
  raw_text text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  archive_reason text,
  CONSTRAINT source_documents_has_content CHECK (
    storage_path IS NOT NULL OR external_url IS NOT NULL OR raw_text IS NOT NULL
  ),
  CONSTRAINT source_documents_file_fields CHECK (
    (storage_path IS NULL AND sha256 IS NULL AND mime_type IS NULL AND byte_size IS NULL)
    OR (storage_path IS NOT NULL AND sha256 IS NOT NULL AND mime_type IS NOT NULL AND byte_size IS NOT NULL)
  ),
  CONSTRAINT source_documents_sha256_format CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT source_documents_storage_path_format CHECK (
    storage_path IS NULL
    OR storage_path ~ '^[0-9]{4}/[0-9]{2}/[0-9a-f]{64}\.(jpg|png|webp|heic|pdf)$'
  ),
  CONSTRAINT source_documents_mime_type_check CHECK (
    mime_type IS NULL
    OR mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf')
  ),
  CONSTRAINT source_documents_byte_size_check CHECK (
    byte_size IS NULL OR (byte_size > 0 AND byte_size <= 20971520)
  ),
  CONSTRAINT source_documents_external_url_format CHECK (
    external_url IS NULL OR external_url ~* '^https?://[^[:space:]]+$'
  ),
  CONSTRAINT source_documents_publication_not_blank CHECK (
    publication_name IS NULL OR length(btrim(publication_name)) > 0
  ),
  CONSTRAINT source_documents_archive_pair CHECK (
    (is_archived AND archived_at IS NOT NULL)
    OR (NOT is_archived AND archived_at IS NULL AND archive_reason IS NULL)
  )
);

COMMENT ON TABLE source_documents IS
  'Original advertisements (newspaper photo, digital newspaper page, web page, lawyer email, manual note). Internal only: anon has no grant. Never deleted; archived instead.';
COMMENT ON COLUMN source_documents.storage_path IS
  'Object name inside the private ad-sources bucket: YYYY/MM/<sha256>.<ext>. Null for a text-only or link-only source.';
COMMENT ON COLUMN source_documents.sha256 IS
  'Hex SHA-256 of the uploaded file. Unique, so the same clipping is stored once.';
COMMENT ON COLUMN source_documents.published_on IS
  'Publication date printed on the newspaper or page, not the upload date.';
COMMENT ON COLUMN source_documents.created_by IS
  'auth.users id of the admin who registered the document.';

CREATE UNIQUE INDEX source_documents_sha256_idx ON source_documents (sha256) WHERE sha256 IS NOT NULL;
CREATE UNIQUE INDEX source_documents_storage_path_idx
  ON source_documents (storage_path)
  WHERE storage_path IS NOT NULL;
CREATE INDEX source_documents_published_on_idx ON source_documents (published_on DESC);
CREATE INDEX source_documents_created_at_idx ON source_documents (created_at DESC);

CREATE TABLE property_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE RESTRICT,
  source_document_id uuid NOT NULL REFERENCES source_documents (id) ON DELETE RESTRICT,
  ad_text text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  unlinked_at timestamptz,
  unlinked_by uuid,
  CONSTRAINT property_sources_unlink_pair CHECK (
    (unlinked_at IS NULL AND unlinked_by IS NULL)
    OR (unlinked_at IS NOT NULL AND unlinked_by IS NOT NULL)
  ),
  CONSTRAINT property_sources_pair_unique UNIQUE (property_id, source_document_id)
);

COMMENT ON TABLE property_sources IS
  'Which advertisement a listing came from. One clipping can hold several listings, and one listing can appear in several sources. Unlinked rows stay for history.';
COMMENT ON COLUMN property_sources.ad_text IS
  'The text of this one ad inside the document, when the document holds several ads.';

CREATE INDEX property_sources_property_idx ON property_sources (property_id) WHERE unlinked_at IS NULL;
CREATE INDEX property_sources_document_idx ON property_sources (source_document_id) WHERE unlinked_at IS NULL;

-- ---------------------------------------------------------------------------
-- No deletes. Same rule as properties.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION prevent_source_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION '% rows are archived or unlinked, never deleted', TG_TABLE_NAME
    USING ERRCODE = '23001';
END;
$$;

CREATE TRIGGER source_documents_prevent_delete
  BEFORE DELETE ON source_documents
  FOR EACH ROW
  EXECUTE FUNCTION prevent_source_delete();

CREATE TRIGGER property_sources_prevent_delete
  BEFORE DELETE ON property_sources
  FOR EACH ROW
  EXECUTE FUNCTION prevent_source_delete();

-- ---------------------------------------------------------------------------
-- Audit. Reuses audit_log from 010. Written as the owner.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION sources_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND to_jsonb(OLD) = to_jsonb(NEW) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.audit_log (table_name, row_id, action, old, new, actor)
  VALUES (
    TG_TABLE_NAME,
    NEW.id,
    CASE WHEN TG_OP = 'INSERT' THEN 'insert' ELSE 'update' END,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    to_jsonb(NEW),
    public.request_user_id()
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER source_documents_audit
  AFTER INSERT OR UPDATE ON source_documents
  FOR EACH ROW
  EXECUTE FUNCTION sources_audit();

CREATE TRIGGER property_sources_audit
  AFTER INSERT OR UPDATE ON property_sources
  FOR EACH ROW
  EXECUTE FUNCTION sources_audit();

REVOKE ALL ON FUNCTION prevent_source_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION sources_audit() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Privileges. Supabase default privileges grant new tables to anon and
-- authenticated; revoke them. Admins read through row policies. Writes only
-- through the functions below. service_role reads, and does not write: Collec
-- gets its own ingest path later.
-- ---------------------------------------------------------------------------

ALTER TABLE source_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_sources ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON source_documents FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON property_sources FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON source_documents TO authenticated, service_role;
GRANT SELECT ON property_sources TO authenticated, service_role;

CREATE POLICY source_documents_admin_select
  ON source_documents
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY source_documents_service_select
  ON source_documents
  FOR SELECT
  TO service_role
  USING (true);

CREATE POLICY property_sources_admin_select
  ON property_sources
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY property_sources_service_select
  ON property_sources
  FOR SELECT
  TO service_role
  USING (true);

-- ---------------------------------------------------------------------------
-- Admin functions
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION require_admin()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := public.request_user_id();
BEGIN
  IF uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  RETURN uid;
END;
$$;

REVOKE ALL ON FUNCTION require_admin() FROM PUBLIC, anon, authenticated, service_role;

-- Registers a document. A file must already be uploaded to ad-sources at
-- storage_path (checked when the storage schema exists). Returns the existing
-- row instead of a duplicate when the same file (sha256) was registered before.
CREATE OR REPLACE FUNCTION register_source_document(
  p_source_type source_type,
  p_publication_name text DEFAULT NULL,
  p_published_on date DEFAULT NULL,
  p_page text DEFAULT NULL,
  p_storage_path text DEFAULT NULL,
  p_sha256 text DEFAULT NULL,
  p_mime_type text DEFAULT NULL,
  p_byte_size integer DEFAULT NULL,
  p_external_url text DEFAULT NULL,
  p_raw_text text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS TABLE (id uuid, created boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := public.require_admin();
  existing uuid;
  object_found boolean;
BEGIN
  IF p_sha256 IS NOT NULL THEN
    SELECT d.id INTO existing
    FROM public.source_documents d
    WHERE d.sha256 = lower(p_sha256);
    IF existing IS NOT NULL THEN
      RETURN QUERY SELECT existing, false;
      RETURN;
    END IF;
  END IF;

  IF p_storage_path IS NOT NULL AND to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = $1 AND name = $2)'
      INTO object_found
      USING 'ad-sources', p_storage_path;
    IF NOT object_found THEN
      RAISE EXCEPTION 'file % is not in the ad-sources bucket', p_storage_path
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN QUERY
  INSERT INTO public.source_documents AS d (
    source_type, publication_name, published_on, page, storage_path, sha256,
    mime_type, byte_size, external_url, raw_text, notes, created_by
  ) VALUES (
    p_source_type,
    NULLIF(btrim(p_publication_name), ''),
    p_published_on,
    NULLIF(btrim(p_page), ''),
    p_storage_path,
    lower(p_sha256),
    p_mime_type,
    p_byte_size,
    NULLIF(btrim(p_external_url), ''),
    NULLIF(btrim(p_raw_text), ''),
    NULLIF(btrim(p_notes), ''),
    uid
  )
  RETURNING d.id, true;
END;
$$;

CREATE OR REPLACE FUNCTION update_source_document(
  p_id uuid,
  p_source_type source_type,
  p_publication_name text,
  p_published_on date,
  p_page text,
  p_external_url text,
  p_raw_text text,
  p_notes text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated uuid;
BEGIN
  PERFORM public.require_admin();

  UPDATE public.source_documents d
  SET
    source_type = p_source_type,
    publication_name = NULLIF(btrim(p_publication_name), ''),
    published_on = p_published_on,
    page = NULLIF(btrim(p_page), ''),
    external_url = NULLIF(btrim(p_external_url), ''),
    raw_text = NULLIF(btrim(p_raw_text), ''),
    notes = NULLIF(btrim(p_notes), '')
  WHERE d.id = p_id
  RETURNING d.id INTO updated;

  IF updated IS NULL THEN
    RAISE EXCEPTION 'source document % not found', p_id USING ERRCODE = 'P0002';
  END IF;
  RETURN updated;
END;
$$;

CREATE OR REPLACE FUNCTION archive_source_document(p_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated uuid;
BEGIN
  PERFORM public.require_admin();

  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'an archive reason is required' USING ERRCODE = '22023';
  END IF;

  UPDATE public.source_documents d
  SET is_archived = true, archived_at = clock_timestamp(), archive_reason = btrim(p_reason)
  WHERE d.id = p_id AND NOT d.is_archived
  RETURNING d.id INTO updated;

  IF updated IS NULL THEN
    RAISE EXCEPTION 'source document % is missing or already archived', p_id USING ERRCODE = 'P0002';
  END IF;
  RETURN updated;
END;
$$;

-- Links a listing to a document. Linking an unlinked pair again restores it.
CREATE OR REPLACE FUNCTION link_property_source(
  p_property_id uuid,
  p_source_document_id uuid,
  p_ad_text text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := public.require_admin();
  link_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.properties p WHERE p.id = p_property_id) THEN
    RAISE EXCEPTION 'property % not found', p_property_id USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.source_documents d WHERE d.id = p_source_document_id AND NOT d.is_archived
  ) THEN
    RAISE EXCEPTION 'source document % is missing or archived', p_source_document_id
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.property_sources AS s (property_id, source_document_id, ad_text, created_by)
  VALUES (p_property_id, p_source_document_id, NULLIF(btrim(p_ad_text), ''), uid)
  ON CONFLICT (property_id, source_document_id) DO UPDATE
    SET unlinked_at = NULL,
        unlinked_by = NULL,
        ad_text = COALESCE(EXCLUDED.ad_text, s.ad_text)
  RETURNING s.id INTO link_id;

  RETURN link_id;
END;
$$;

CREATE OR REPLACE FUNCTION unlink_property_source(p_link_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := public.require_admin();
  updated uuid;
BEGIN
  UPDATE public.property_sources s
  SET unlinked_at = clock_timestamp(), unlinked_by = uid
  WHERE s.id = p_link_id AND s.unlinked_at IS NULL
  RETURNING s.id INTO updated;

  IF updated IS NULL THEN
    RAISE EXCEPTION 'link % is missing or already unlinked', p_link_id USING ERRCODE = 'P0002';
  END IF;
  RETURN updated;
END;
$$;

-- Admins have no SELECT on properties (anon sees active rows only). These two
-- functions give the admin app the fields it needs to find and show listings
-- in every status, without widening the table grants.
CREATE OR REPLACE FUNCTION admin_search_properties(p_query text DEFAULT NULL, p_limit integer DEFAULT 20)
RETURNS TABLE (
  id uuid,
  address text,
  city text,
  property_type property_type,
  status property_status,
  law_firm text,
  auction_at timestamptz,
  gush integer,
  helka integer,
  is_archived boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  needle text := NULLIF(btrim(p_query), '');
BEGIN
  PERFORM public.require_admin();

  RETURN QUERY
  SELECT p.id, p.address, p.city, p.property_type, p.status, p.law_firm, p.auction_at,
         p.gush, p.helka, p.is_archived
  FROM public.properties p
  WHERE needle IS NULL
     OR p.address ILIKE '%' || needle || '%'
     OR p.city ILIKE '%' || needle || '%'
     OR p.law_firm ILIKE '%' || needle || '%'
     OR p.normalized_address ILIKE '%' || public.normalize_address(needle) || '%'
     OR (needle ~ '^[0-9]+$' AND (p.gush::text = needle OR p.helka::text = needle))
  ORDER BY p.is_archived, p.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
END;
$$;

CREATE OR REPLACE FUNCTION admin_source_links(p_source_document_id uuid)
RETURNS TABLE (
  link_id uuid,
  property_id uuid,
  address text,
  city text,
  property_type property_type,
  status property_status,
  law_firm text,
  auction_at timestamptz,
  ad_text text,
  linked_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.require_admin();

  RETURN QUERY
  SELECT s.id, p.id, p.address, p.city, p.property_type, p.status, p.law_firm, p.auction_at,
         s.ad_text, s.created_at
  FROM public.property_sources s
  JOIN public.properties p ON p.id = s.property_id
  WHERE s.source_document_id = p_source_document_id
    AND s.unlinked_at IS NULL
  ORDER BY s.created_at;
END;
$$;

DO $grants$
DECLARE
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'register_source_document(source_type, text, date, text, text, text, text, integer, text, text, text)',
    'update_source_document(uuid, source_type, text, date, text, text, text, text)',
    'archive_source_document(uuid, text)',
    'link_property_source(uuid, uuid, text)',
    'unlink_property_source(uuid)',
    'admin_search_properties(text, integer)',
    'admin_source_links(uuid)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
  END LOOP;
END
$grants$;

-- Admin list: each document with how many listings it is linked to.
CREATE VIEW admin_source_documents
WITH (security_invoker = true) AS
SELECT
  d.*,
  (
    SELECT count(*)::integer
    FROM property_sources s
    WHERE s.source_document_id = d.id
      AND s.unlinked_at IS NULL
  ) AS linked_properties
FROM source_documents d;

COMMENT ON VIEW admin_source_documents IS
  'source_documents plus the number of linked listings. security_invoker, so only admins (and service_role) see rows.';

REVOKE ALL ON admin_source_documents FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON admin_source_documents TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Private bucket. Skipped when Storage is absent, like 007.
-- Admins upload and read (signed URLs). Nobody updates or deletes an object.
-- ---------------------------------------------------------------------------

DO $bucket$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not available; ad-sources bucket was not created';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public)
  VALUES ('ad-sources', 'ad-sources', false)
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        name = EXCLUDED.name;

  -- Hosted Supabase has these columns. The test stub does not.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'storage' AND table_name = 'buckets' AND column_name = 'file_size_limit'
  ) THEN
    EXECUTE $sql$
      UPDATE storage.buckets
      SET file_size_limit = 20971520,
          allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']
      WHERE id = 'ad-sources'
    $sql$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'ad_sources_admin_read'
  ) THEN
    CREATE POLICY ad_sources_admin_read
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (bucket_id = 'ad-sources' AND public.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'ad_sources_admin_insert'
  ) THEN
    CREATE POLICY ad_sources_admin_insert
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'ad-sources'
        AND public.is_admin()
        AND name ~ '^[0-9]{4}/[0-9]{2}/[0-9a-f]{64}\.(jpg|png|webp|heic|pdf)$'
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'ad_sources_service_read'
  ) THEN
    CREATE POLICY ad_sources_service_read
      ON storage.objects
      FOR SELECT
      TO service_role
      USING (bucket_id = 'ad-sources');
  END IF;
EXCEPTION
  WHEN insufficient_privilege OR undefined_column OR undefined_table OR not_null_violation THEN
    RAISE NOTICE 'ad-sources bucket was not created (%). Create a PRIVATE bucket of that name in the dashboard. Add select and insert policies for authenticated with public.is_admin(). No anon policy.', SQLERRM;
END
$bucket$;
