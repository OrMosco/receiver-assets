-- Private documents for a receiver-sale listing: appraisals, registry extracts, plans.
-- Apply after 010_admin_review.sql and 011_seed_cleanup.sql (filename order).
-- 010 supplies audit_log, request_user_id(), and is_admin(). There is no Postgres
-- role named admin. An admin is an authenticated user for whom is_admin() is true.
--
-- The bucket is private. anon has no storage policy. public = false blocks the
-- public object URL. A leaked service key still bypasses storage RLS on hosted
-- Supabase when service_role has BYPASSRLS; the table CHECK and the server
-- ingest path are what keep object names under properties/<property_id>/<file>.
--
-- anon has no privileges on property_documents. The only anon read is
-- property_documents_public, which lists safe columns and only rows that are
-- approved and belong to an active, unarchived property. The view runs as its
-- owner (security_invoker = false) because anon cannot select the base table.
-- security_barrier stops a caller predicate from observing hidden rows.
-- The anon SELECT policy is defense in depth if a later grant is added.
-- Do not GRANT anon on property_documents.

-- ---------------------------------------------------------------------------
-- Path and publication predicates. Created before the table so the CHECK and
-- the policies can call them. Neither function reads a secret by itself.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION property_document_object_name_ok(object_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT
    object_name IS NOT NULL
    AND split_part(object_name, '/', 1) = 'properties'
    AND split_part(object_name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND split_part(object_name, '/', 3) <> ''
    AND split_part(object_name, '/', 4) = ''
    AND object_name !~ '[[:space:]]'
    AND position('..' IN object_name) = 0;
$$;

COMMENT ON FUNCTION property_document_object_name_ok(text) IS
  'True for a storage object name properties/<uuid>/<file> with one file segment, no whitespace, and no dot-dot.';

CREATE OR REPLACE FUNCTION property_document_storage_path_ok(p_property_id uuid, p_storage_path text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT
    public.property_document_object_name_ok(p_storage_path)
    AND split_part(p_storage_path, '/', 2) = p_property_id::text;
$$;

COMMENT ON FUNCTION property_document_storage_path_ok(uuid, text) IS
  'True when the object name is a property-document path and its uuid segment is this property id.';

CREATE OR REPLACE FUNCTION property_document_row_is_public(
  p_approved boolean,
  p_status property_status,
  p_archived boolean
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p_approved AND p_status = 'active' AND NOT p_archived;
$$;

COMMENT ON FUNCTION property_document_row_is_public(boolean, property_status, boolean) IS
  'Publication rule shared by the public view, the anon SELECT policy, and the signed-URL function.';

REVOKE ALL ON FUNCTION property_document_object_name_ok(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION property_document_storage_path_ok(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION property_document_row_is_public(boolean, property_status, boolean) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION property_document_object_name_ok(text)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION property_document_storage_path_ok(uuid, text)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION property_document_row_is_public(boolean, property_status, boolean)
  TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Table. properties cannot be deleted while properties_prevent_delete is on.
-- ON DELETE CASCADE still applies if that trigger is disabled, as 011 does
-- for the demo rows.
-- ---------------------------------------------------------------------------

CREATE TABLE property_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  doc_type text NOT NULL,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  sha256 text NOT NULL,
  source_email_from text,
  source_email_subject text,
  source_message_id text,
  law_firm text,
  document_date date,
  received_at timestamptz NOT NULL DEFAULT now(),
  extracted_text text,
  approved_for_publish boolean NOT NULL DEFAULT false,
  approved_at timestamptz,
  approved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT property_documents_doc_type_check CHECK (
    doc_type IN (
      'appraisal',
      'registry_extract',
      'floor_plan',
      'rights_calc',
      'areas_table',
      'other'
    )
  ),
  CONSTRAINT property_documents_file_name_check CHECK (
    length(btrim(file_name)) > 0 AND length(file_name) <= 160 AND position('/' IN file_name) = 0
  ),
  CONSTRAINT property_documents_storage_path_key UNIQUE (storage_path),
  CONSTRAINT property_documents_storage_path_check CHECK (
    public.property_document_storage_path_ok(property_id, storage_path)
  ),
  CONSTRAINT property_documents_mime_type_check CHECK (
    mime_type IN (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
  ),
  CONSTRAINT property_documents_size_bytes_check CHECK (
    size_bytes > 0 AND size_bytes <= 26214400
  ),
  CONSTRAINT property_documents_sha256_check CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT property_documents_property_sha256_key UNIQUE (property_id, sha256),
  CONSTRAINT property_documents_source_email_from_check CHECK (
    source_email_from IS NULL
    OR (length(btrim(source_email_from)) > 0 AND length(source_email_from) <= 320)
  ),
  CONSTRAINT property_documents_source_email_subject_check CHECK (
    source_email_subject IS NULL OR length(source_email_subject) <= 998
  ),
  CONSTRAINT property_documents_source_message_id_check CHECK (
    source_message_id IS NULL
    OR (length(btrim(source_message_id)) > 0 AND length(source_message_id) <= 998)
  ),
  CONSTRAINT property_documents_law_firm_check CHECK (
    law_firm IS NULL OR (length(btrim(law_firm)) > 0 AND length(law_firm) <= 200)
  ),
  CONSTRAINT property_documents_approval_check CHECK (
    (
      NOT approved_for_publish
      AND approved_at IS NULL
      AND approved_by IS NULL
    )
    OR (
      approved_for_publish
      AND approved_at IS NOT NULL
      AND approved_by IS NOT NULL
    )
  )
);

COMMENT ON TABLE property_documents IS
  'Files received for a listing. Bytes live in the private property-documents bucket. New rows are not approved for publish. extracted_text is for a later summary and RAG chatbot and is not public.';
COMMENT ON COLUMN property_documents.storage_path IS
  'Object name inside the property-documents bucket: properties/<property_id>/<file>. Not a public URL. Unique.';
COMMENT ON COLUMN property_documents.sha256 IS
  'Lowercase hex SHA-256 of the bytes. Unique per property so the same file is not stored twice.';
COMMENT ON COLUMN property_documents.extracted_text IS
  'Nullable text extracted from the file. For later summaries and a RAG chatbot. Omitted from property_documents_public and from the audit payload body.';
COMMENT ON COLUMN property_documents.approved_for_publish IS
  'False until an admin or service_role write stamps approved_at and approved_by. The public view and the signed-URL function both require true.';
COMMENT ON COLUMN property_documents.approved_by IS
  'auth.users id of the admin who approved the document. Not a foreign key, so deleting the user keeps the id. Not on the public view.';
COMMENT ON COLUMN property_documents.source_email_from IS
  'From header of the message that carried the file. Not on the public view.';

-- Listing index. The unique (property_id, sha256) index also starts with property_id;
-- this one is the plain property lookup the catalog uses.
CREATE INDEX property_documents_property_id_idx ON property_documents (property_id);

-- ---------------------------------------------------------------------------
-- Audit. Fits audit_log from 010: action insert or update, table_name
-- property_documents. property_change_proposals does not fit; its reasons are
-- only reviewed_locked and legacy_status for a properties upsert.
-- service_role cannot INSERT into audit_log (010). The trigger is SECURITY
-- DEFINER so the write still happens. extracted_text is replaced with a
-- presence flag and a length so the log does not keep a second copy of the body.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION property_documents_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  action_name text;
  row_id uuid;
  old_json jsonb;
  new_json jsonb;
BEGIN
  IF TG_OP = 'UPDATE' AND to_jsonb(OLD) = to_jsonb(NEW) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    action_name := 'insert';
    row_id := NEW.id;
    old_json := NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    action_name := 'update';
    row_id := NEW.id;
    old_json := (to_jsonb(OLD) - 'extracted_text') || jsonb_build_object(
      'extracted_text_present', OLD.extracted_text IS NOT NULL,
      'extracted_text_length', COALESCE(length(OLD.extracted_text), 0)
    );
  ELSE
    RETURN COALESCE(NEW, OLD);
  END IF;

  new_json := (to_jsonb(NEW) - 'extracted_text') || jsonb_build_object(
    'extracted_text_present', NEW.extracted_text IS NOT NULL,
    'extracted_text_length', COALESCE(length(NEW.extracted_text), 0)
  );

  INSERT INTO public.audit_log (table_name, row_id, action, old, new, actor)
  VALUES ('property_documents', row_id, action_name, old_json, new_json, public.request_user_id());

  RETURN COALESCE(NEW, OLD);
END;
$$;

COMMENT ON FUNCTION property_documents_audit() IS
  'Writes audit_log for property_documents inserts and updates. Drops extracted_text from the payload. SECURITY DEFINER so service_role does not need INSERT on audit_log.';

CREATE TRIGGER property_documents_audit
  AFTER INSERT OR UPDATE ON property_documents
  FOR EACH ROW
  EXECUTE FUNCTION property_documents_audit();

REVOKE ALL ON FUNCTION property_documents_audit() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION property_documents_audit() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Signed URL lookup. Returns the object name only when the document is
-- approved and the listing is publicly visible. Null otherwise, so a miss and
-- a draft look the same. anon and authenticated cannot execute it. The Next.js
-- route calls it with the service role and then signs that path for 10 minutes.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION property_document_publishable_path(p_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT d.storage_path
  FROM public.property_documents AS d
  JOIN public.properties AS p ON p.id = d.property_id
  WHERE d.id = p_id
    AND public.property_document_row_is_public(d.approved_for_publish, p.status, p.is_archived);
$$;

COMMENT ON FUNCTION property_document_publishable_path(uuid) IS
  'Object name for a signed URL, or null when the document is missing, unapproved, or the listing is not active and unarchived. SECURITY DEFINER. Execute is granted to service_role only.';

REVOKE ALL ON FUNCTION property_document_publishable_path(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION property_document_publishable_path(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Privileges. Supabase default privileges grant new tables to anon,
-- authenticated, and service_role. Revoke those, then grant writes back.
-- anon receives nothing on the base table.
-- ---------------------------------------------------------------------------

ALTER TABLE property_documents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON property_documents FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON property_documents TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON property_documents TO authenticated;

CREATE POLICY property_documents_anon_select
  ON property_documents
  FOR SELECT
  TO anon
  USING (
    EXISTS (
      SELECT 1
      FROM public.properties AS p
      WHERE p.id = property_documents.property_id
        AND public.property_document_row_is_public(
          property_documents.approved_for_publish,
          p.status,
          p.is_archived
        )
    )
  );

CREATE POLICY property_documents_admin_all
  ON property_documents
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY property_documents_service_all
  ON property_documents
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Owner rights, on purpose: anon has no SELECT on the base table, so a
-- security_invoker view would fail for anon. The WHERE clause is the filter.
CREATE VIEW property_documents_public
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  d.id,
  d.property_id,
  d.doc_type,
  d.file_name,
  d.mime_type,
  d.size_bytes,
  d.law_firm,
  d.document_date,
  d.received_at,
  d.approved_for_publish,
  d.approved_at,
  d.created_at
FROM property_documents AS d
JOIN properties AS p ON p.id = d.property_id
WHERE public.property_document_row_is_public(d.approved_for_publish, p.status, p.is_archived);

COMMENT ON VIEW property_documents_public IS
  'Approved documents on an active, unarchived listing. Safe columns only: no email fields, no extracted_text, no storage_path, no sha256, no approved_by. security_barrier and security_invoker = false. anon SELECT is granted on this view and not on property_documents. File bytes are not in the view; the server mints a short-lived signed URL.';

REVOKE ALL ON property_documents_public FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON property_documents_public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Private bucket. Skipped when Storage is absent or the migration role cannot
-- write it, so the table above still commits. No anon policy is created.
-- Hosted service_role may BYPASSRLS; do not mark the bucket public.
-- ---------------------------------------------------------------------------

DO $bucket$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not available; property-documents bucket was not created';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public)
  VALUES ('property-documents', 'property-documents', false)
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        name = EXCLUDED.name;

  BEGIN
    UPDATE storage.buckets
    SET
      file_size_limit = 26214400,
      allowed_mime_types = ARRAY[
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      ]::text[]
    WHERE id = 'property-documents';
  EXCEPTION
    WHEN undefined_column THEN
      RAISE NOTICE 'storage.buckets has no size or mime columns; property-documents limits were not stored on the bucket';
  END;

  DROP POLICY IF EXISTS property_documents_service_all ON storage.objects;
  CREATE POLICY property_documents_service_all
    ON storage.objects
    FOR ALL
    TO service_role
    USING (
      bucket_id = 'property-documents'
      AND public.property_document_object_name_ok(name)
    )
    WITH CHECK (
      bucket_id = 'property-documents'
      AND public.property_document_object_name_ok(name)
    );

  DROP POLICY IF EXISTS property_documents_admin_all ON storage.objects;
  CREATE POLICY property_documents_admin_all
    ON storage.objects
    FOR ALL
    TO authenticated
    USING (
      bucket_id = 'property-documents'
      AND public.is_admin()
      AND public.property_document_object_name_ok(name)
    )
    WITH CHECK (
      bucket_id = 'property-documents'
      AND public.is_admin()
      AND public.property_document_object_name_ok(name)
    );
EXCEPTION
  WHEN insufficient_privilege OR undefined_column OR undefined_table OR not_null_violation THEN
    RAISE NOTICE 'property-documents bucket was not created (%). Create a private bucket of that name. Do not mark it public. Add no anon policy. Allow service_role, and authenticated only when is_admin(), for object names properties/<uuid>/<file>.', SQLERRM;
END
$bucket$;

-- ---------------------------------------------------------------------------
-- Rollback (not applied). The migrate runner has no down migrations.
-- Run this by hand, as the owner, only when nothing depends on 012 anymore.
--
-- BEGIN;
-- DROP POLICY IF EXISTS property_documents_admin_all ON storage.objects;
-- DROP POLICY IF EXISTS property_documents_service_all ON storage.objects;
-- DELETE FROM storage.objects WHERE bucket_id = 'property-documents';
-- DELETE FROM storage.buckets WHERE id = 'property-documents';
-- DROP VIEW IF EXISTS property_documents_public;
-- DROP TRIGGER IF EXISTS property_documents_audit ON property_documents;
-- DROP FUNCTION IF EXISTS property_documents_audit();
-- DROP FUNCTION IF EXISTS property_document_publishable_path(uuid);
-- DROP TABLE IF EXISTS property_documents;
-- DROP FUNCTION IF EXISTS property_document_row_is_public(boolean, property_status, boolean);
-- DROP FUNCTION IF EXISTS property_document_storage_path_ok(uuid, text);
-- DROP FUNCTION IF EXISTS property_document_object_name_ok(text);
-- DELETE FROM schema_migrations WHERE version = '012_property_documents.sql';
-- COMMIT;
-- ---------------------------------------------------------------------------
