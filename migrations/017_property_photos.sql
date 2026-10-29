-- Property photos taken from law-firm replies: direct images (WhatsApp JPEGs)
-- and photos inside appraisal or tender PDFs. Design: docs/photo-extraction.md.
-- Apply after 016_property_location.sql (filename order).
--
-- Decision of 29/10/2026: Or approves every photo before it is public, the same
-- way he approves listings. For now Bobo extracts and classifies by hand on a
-- daily routine and writes candidates with a script as service_role or as the
-- database owner. A vision model (Gemini on the AI Gateway free tier) may do
-- the classification later; the classifier column records who classified.
--
-- What this file does:
--   1. property_documents (012) accepts JPEG, PNG, WebP, HEIC, and DOCX, and the
--      doc types photo and tender. A raw image document cannot be approved for
--      publish. Every other 012 rule is unchanged.
--   2. property_document_photo_scans: one row per document per scanner_version,
--      so a rerun skips documents that were already scanned.
--   3. property_photo_candidates: pending, approved, or rejected.
--   4. Private bucket property-photo-candidates for the extracted files.
--   5. approve_property_photo, reject_property_photo, mark_property_photo_published,
--      set_property_cover_photo.
--   6. property_photos_public: approved, published photos on an active,
--      unarchived listing. The only thing anon can read.
--
-- Approval rule. service_role, anon, and authenticated cannot write
-- status = 'approved', cannot set the decision columns, and cannot set
-- public_path or is_cover. Only the decision functions can. They run for an
-- admin (is_admin(), JWT user in admin_users) or for the database owner from
-- the SQL editor or psql, because no admin user exists yet. Execute is granted
-- to authenticated only. service_role and anon cannot call them.
--
-- Not touched: properties_guard_publication (016), properties_with_days_left
-- (016), approve_property (010), the 012 view, functions, and policies, the 014
-- outreach columns, and the 015 tables. properties.image_url changes only through
-- set_property_cover_photo, which runs as the owner, so the 016 guard does not
-- turn the change into a proposal.

-- ---------------------------------------------------------------------------
-- 1. property_documents: photos and DOCX
-- ---------------------------------------------------------------------------

ALTER TABLE property_documents DROP CONSTRAINT property_documents_mime_type_check;
ALTER TABLE property_documents ADD CONSTRAINT property_documents_mime_type_check CHECK (
  mime_type IN (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic'
  )
);

ALTER TABLE property_documents DROP CONSTRAINT property_documents_doc_type_check;
ALTER TABLE property_documents ADD CONSTRAINT property_documents_doc_type_check CHECK (
  doc_type IN (
    'appraisal',
    'registry_extract',
    'floor_plan',
    'rights_calc',
    'areas_table',
    'tender',
    'photo',
    'other'
  )
);

-- A raw image keeps its EXIF (GPS, phone model, time) and may show faces, so
-- it never goes public through property_documents_public. Its cleaned copy goes
-- public through property_photo_candidates instead.
ALTER TABLE property_documents ADD CONSTRAINT property_documents_image_not_published CHECK (
  NOT approved_for_publish OR mime_type NOT LIKE 'image/%'
);

-- Target for the candidate foreign key, so a candidate's source document
-- belongs to the same property. id is already the primary key.
ALTER TABLE property_documents
  ADD CONSTRAINT property_documents_id_property_key UNIQUE (id, property_id);

-- ---------------------------------------------------------------------------
-- 2. Scan log
-- ---------------------------------------------------------------------------

CREATE TABLE property_document_photo_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES property_documents (id) ON DELETE CASCADE,
  scanner_version text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  classifier text NOT NULL,
  pages_total integer,
  pages_sent integer,
  candidates_found integer,
  input_tokens integer,
  output_tokens integer,
  cost_usd numeric(10, 5),
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT property_document_photo_scans_document_version_key UNIQUE (document_id, scanner_version),
  CONSTRAINT property_document_photo_scans_version_check CHECK (
    length(btrim(scanner_version)) > 0 AND length(scanner_version) <= 40
  ),
  CONSTRAINT property_document_photo_scans_status_check CHECK (
    status IN ('running', 'done', 'failed')
  ),
  CONSTRAINT property_document_photo_scans_finished_check CHECK (
    (status = 'running' AND finished_at IS NULL)
    OR (status IN ('done', 'failed') AND finished_at IS NOT NULL)
  ),
  CONSTRAINT property_document_photo_scans_classifier_check CHECK (
    length(btrim(classifier)) > 0 AND length(classifier) <= 80
  ),
  CONSTRAINT property_document_photo_scans_counts_check CHECK (
    (pages_total IS NULL OR pages_total >= 0)
    AND (pages_sent IS NULL OR pages_sent >= 0)
    AND (candidates_found IS NULL OR candidates_found >= 0)
    AND (input_tokens IS NULL OR input_tokens >= 0)
    AND (output_tokens IS NULL OR output_tokens >= 0)
    AND (cost_usd IS NULL OR cost_usd >= 0)
  )
);

COMMENT ON TABLE property_document_photo_scans IS
  'One row per document and scanner_version. A document with a done row for the current version is not scanned again. Bump scanner_version to rescan on purpose. Internal; anon has no access.';
COMMENT ON COLUMN property_document_photo_scans.classifier IS
  'Who classified: bobo-manual while Bobo does it by hand, or a model id such as google/gemini-2.5-flash.';

-- ---------------------------------------------------------------------------
-- 3. Candidates
-- ---------------------------------------------------------------------------

CREATE TABLE property_photo_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  source_document_id uuid NOT NULL,
  source_kind text NOT NULL,
  page integer,
  bbox integer [],
  sha256 text NOT NULL,
  dhash bit(64),
  width integer NOT NULL,
  height integer NOT NULL,
  mime_type text NOT NULL DEFAULT 'image/jpeg',
  storage_path text NOT NULL,
  classification text NOT NULL,
  subject text,
  quality text NOT NULL,
  quality_score smallint,
  flags jsonb NOT NULL DEFAULT '{}'::jsonb,
  blur_required boolean NOT NULL DEFAULT false,
  confidence real,
  classifier text NOT NULL,
  scanner_version text NOT NULL,
  duplicate_of uuid,
  status text NOT NULL DEFAULT 'pending',
  rejected_reason text,
  decided_at timestamptz,
  decided_by uuid,
  decided_via text,
  decision_note text,
  public_path text,
  is_cover boolean NOT NULL DEFAULT false,
  sort_order integer,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT property_photo_candidates_id_property_key UNIQUE (id, property_id),
  CONSTRAINT property_photo_candidates_property_sha256_key UNIQUE (property_id, sha256),
  CONSTRAINT property_photo_candidates_storage_path_key UNIQUE (storage_path),
  CONSTRAINT property_photo_candidates_public_path_key UNIQUE (public_path),
  CONSTRAINT property_photo_candidates_source_fkey
    FOREIGN KEY (source_document_id, property_id)
    REFERENCES property_documents (id, property_id) ON DELETE CASCADE,
  CONSTRAINT property_photo_candidates_duplicate_fkey
    FOREIGN KEY (duplicate_of, property_id)
    REFERENCES property_photo_candidates (id, property_id),
  CONSTRAINT property_photo_candidates_not_self_duplicate CHECK (duplicate_of IS DISTINCT FROM id),
  CONSTRAINT property_photo_candidates_source_kind_check CHECK (
    source_kind IN ('pdf_embedded', 'pdf_render_crop', 'direct_image', 'docx_media')
  ),
  CONSTRAINT property_photo_candidates_page_check CHECK (
    (source_kind IN ('pdf_embedded', 'pdf_render_crop') AND page IS NOT NULL AND page >= 1)
    OR (source_kind IN ('direct_image', 'docx_media') AND page IS NULL)
  ),
  CONSTRAINT property_photo_candidates_bbox_check CHECK (
    bbox IS NULL
    OR (
      array_ndims(bbox) = 1
      AND cardinality(bbox) = 4
      AND array_position(bbox, NULL) IS NULL
      AND bbox[1] >= 0 AND bbox[2] >= 0
      AND bbox[3] <= 1000 AND bbox[4] <= 1000
      AND bbox[1] < bbox[3] AND bbox[2] < bbox[4]
    )
  ),
  CONSTRAINT property_photo_candidates_sha256_check CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT property_photo_candidates_size_check CHECK (
    width > 0 AND height > 0 AND width <= 20000 AND height <= 20000
  ),
  CONSTRAINT property_photo_candidates_mime_type_check CHECK (
    mime_type IN ('image/jpeg', 'image/png', 'image/webp')
  ),
  -- properties/<property_id>/<sha256>.<ext> in the property-photo-candidates bucket.
  CONSTRAINT property_photo_candidates_storage_path_check CHECK (
    public.property_document_storage_path_ok(property_id, storage_path)
    AND split_part(storage_path, '/', 3) ~ ('^' || sha256 || '\.(jpg|png|webp)$')
  ),
  -- Object name in the public property-images bucket. Set by approve_property_photo.
  CONSTRAINT property_photo_candidates_public_path_check CHECK (
    public_path IS NULL
    OR public_path = 'properties/' || property_id::text || '/' || sha256 || '.jpg'
  ),
  CONSTRAINT property_photo_candidates_classification_check CHECK (
    classification IN ('facade', 'interior', 'view', 'plan', 'map', 'junk')
  ),
  CONSTRAINT property_photo_candidates_subject_check CHECK (
    subject IS NULL OR length(subject) <= 60
  ),
  CONSTRAINT property_photo_candidates_quality_check CHECK (quality IN ('high', 'medium', 'low')),
  CONSTRAINT property_photo_candidates_quality_score_check CHECK (
    quality_score IS NULL OR quality_score BETWEEN 1 AND 5
  ),
  CONSTRAINT property_photo_candidates_flags_check CHECK (jsonb_typeof(flags) = 'object'),
  CONSTRAINT property_photo_candidates_blur_check CHECK (
    blur_required
    OR (
      COALESCE((flags ->> 'faces')::boolean, false) = false
      AND COALESCE((flags ->> 'license_plates')::boolean, false) = false
    )
  ),
  CONSTRAINT property_photo_candidates_confidence_check CHECK (
    confidence IS NULL OR (confidence >= 0 AND confidence <= 1)
  ),
  CONSTRAINT property_photo_candidates_classifier_check CHECK (
    length(btrim(classifier)) > 0 AND length(classifier) <= 80
  ),
  CONSTRAINT property_photo_candidates_status_check CHECK (
    status IN ('pending', 'approved', 'rejected')
  ),
  CONSTRAINT property_photo_candidates_decided_via_check CHECK (
    decided_via IS NULL OR decided_via IN ('admin', 'owner', 'auto')
  ),
  CONSTRAINT property_photo_candidates_decision_check CHECK (
    (status = 'pending' AND decided_at IS NULL AND decided_via IS NULL AND rejected_reason IS NULL)
    OR (status = 'approved' AND decided_at IS NOT NULL AND decided_via IN ('admin', 'owner')
      AND public_path IS NOT NULL AND rejected_reason IS NULL)
    OR (status = 'rejected' AND decided_at IS NOT NULL AND decided_via IS NOT NULL
      AND rejected_reason IS NOT NULL AND length(btrim(rejected_reason)) > 0)
  ),
  -- An automatic rejection is only for junk or a duplicate.
  CONSTRAINT property_photo_candidates_auto_check CHECK (
    decided_via IS DISTINCT FROM 'auto'
    OR (status = 'rejected' AND rejected_reason IN ('auto_junk', 'duplicate'))
  ),
  CONSTRAINT property_photo_candidates_cover_check CHECK (
    NOT is_cover OR (status = 'approved' AND published_at IS NOT NULL)
  ),
  CONSTRAINT property_photo_candidates_published_check CHECK (
    published_at IS NULL OR status = 'approved'
  ),
  CONSTRAINT property_photo_candidates_note_check CHECK (
    decision_note IS NULL OR length(decision_note) <= 500
  )
);

COMMENT ON TABLE property_photo_candidates IS
  'Photos extracted from property_documents. Private. Files live in the private property-photo-candidates bucket. Nothing is public until approve_property_photo (admin or database owner) and mark_property_photo_published. anon reads property_photos_public only.';
COMMENT ON COLUMN property_photo_candidates.bbox IS
  'Crop box [x0, y0, x1, y1] in 0..1000 page coordinates. Null for a direct image.';
COMMENT ON COLUMN property_photo_candidates.dhash IS
  '64-bit difference hash, for near-duplicates across documents of the same property.';
COMMENT ON COLUMN property_photo_candidates.flags IS
  'faces, license_plates, personal_items, burned_timestamp, watermark, grayscale_scan (booleans). faces or license_plates requires blur_required.';
COMMENT ON COLUMN property_photo_candidates.blur_required IS
  'True when faces or license plates are visible. approve_property_photo refuses it unless p_allow_flagged is true.';
COMMENT ON COLUMN property_photo_candidates.classifier IS
  'bobo-manual while Bobo classifies by hand, or a model id such as google/gemini-2.5-flash.';
COMMENT ON COLUMN property_photo_candidates.decided_via IS
  'admin (JWT admin), owner (database owner, for example Bobo running Or''s chat decision), or auto (script rejection of junk or a duplicate).';
COMMENT ON COLUMN property_photo_candidates.public_path IS
  'Object name in the public property-images bucket: properties/<property_id>/<sha256>.jpg. Set on approval. The file is uploaded after approval, then mark_property_photo_published sets published_at.';

CREATE INDEX property_photo_candidates_queue_idx
  ON property_photo_candidates (property_id, created_at)
  WHERE status = 'pending';
CREATE UNIQUE INDEX property_photo_candidates_one_cover_idx
  ON property_photo_candidates (property_id)
  WHERE is_cover;
CREATE INDEX property_photo_candidates_source_idx
  ON property_photo_candidates (source_document_id);

-- ---------------------------------------------------------------------------
-- Caller check for the decision functions. SECURITY DEFINER switches
-- current_user to the owner but keeps session_user and the role setting, so
-- an API request (PostgREST logs in as authenticator and sets role) is told
-- apart from the owner in the SQL editor or psql.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION property_photo_caller_is_api()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    session_user::text IN ('authenticator', 'anon', 'authenticated', 'service_role')
    OR COALESCE(current_setting('role', true), 'none') IN ('authenticator', 'anon', 'authenticated', 'service_role');
$$;

COMMENT ON FUNCTION property_photo_caller_is_api() IS
  'True when the request comes through an API role (session_user or SET ROLE is anon, authenticated, service_role, or authenticator). False for the database owner in the SQL editor or psql.';

CREATE OR REPLACE FUNCTION property_photo_require_decider()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.property_photo_caller_is_api() THEN
    RETURN 'owner';
  END IF;
  IF COALESCE(current_setting('role', true), 'none') = 'authenticated'
     AND public.request_user_id() IS NOT NULL
     AND public.is_admin()
  THEN
    RETURN 'admin';
  END IF;
  RAISE EXCEPTION 'photo decisions require an admin or the database owner'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION property_photo_require_decider() IS
  'Returns admin or owner, or raises 42501. service_role and anon are refused even when they can execute the caller.';

-- ---------------------------------------------------------------------------
-- Write guard. SECURITY INVOKER so current_user is the writer. The decision
-- functions run as the owner and pass. Script writes (service_role, or the
-- owner) insert pending rows or automatic rejections, and edit
-- classification fields while a row is pending.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION property_photo_candidates_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  writer text := current_user;
  api_writer boolean := current_user IN ('anon', 'authenticated', 'service_role', 'authenticator');
BEGIN
  NEW.updated_at := now();

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := COALESCE(NEW.created_at, now());
    IF api_writer THEN
      IF NEW.status = 'approved' OR NEW.decided_via IN ('admin', 'owner')
         OR NEW.public_path IS NOT NULL OR NEW.is_cover OR NEW.published_at IS NOT NULL
         OR NEW.decided_by IS NOT NULL
      THEN
        RAISE EXCEPTION '% cannot approve or publish a photo; use approve_property_photo()', writer
          USING ERRCODE = '42501';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NOT api_writer THEN
    RETURN NEW;
  END IF;

  IF NEW.property_id IS DISTINCT FROM OLD.property_id
     OR NEW.sha256 IS DISTINCT FROM OLD.sha256
     OR NEW.source_document_id IS DISTINCT FROM OLD.source_document_id
  THEN
    RAISE EXCEPTION 'property_id, sha256, and source_document_id cannot change'
      USING ERRCODE = '42501';
  END IF;

  -- The only publication column an API writer may set: published_at, once,
  -- through mark_property_photo_published (which runs as the owner). Direct
  -- writes to any decision column are refused.
  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
     OR NEW.decided_by IS DISTINCT FROM OLD.decided_by
     OR NEW.decided_via IS DISTINCT FROM OLD.decided_via
     OR NEW.rejected_reason IS DISTINCT FROM OLD.rejected_reason
     OR NEW.decision_note IS DISTINCT FROM OLD.decision_note
     OR NEW.public_path IS DISTINCT FROM OLD.public_path
     OR NEW.is_cover IS DISTINCT FROM OLD.is_cover
     OR NEW.published_at IS DISTINCT FROM OLD.published_at
  THEN
    -- A pending row may be auto-rejected by the script (junk or duplicate).
    IF OLD.status = 'pending'
       AND NEW.status = 'rejected'
       AND NEW.decided_via = 'auto'
       AND NEW.decided_by IS NULL
       AND NEW.public_path IS NOT DISTINCT FROM OLD.public_path
       AND NEW.is_cover = OLD.is_cover
       AND NEW.published_at IS NOT DISTINCT FROM OLD.published_at
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION '% cannot change a photo decision; use approve_property_photo() or reject_property_photo()', writer
      USING ERRCODE = '42501';
  END IF;

  -- Classification edits only while the row waits for Or.
  IF OLD.status <> 'pending' AND to_jsonb(NEW) - 'updated_at' IS DISTINCT FROM to_jsonb(OLD) - 'updated_at' THEN
    RAISE EXCEPTION '% cannot edit a decided photo', writer
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION property_photo_candidates_guard() IS
  'BEFORE write guard. API roles insert pending rows (or auto rejections), edit them while pending, and auto-reject junk or duplicates. They cannot approve, publish, set the cover, or touch a decided row. SECURITY INVOKER so current_user is the writer.';

CREATE TRIGGER property_photo_candidates_guard
  BEFORE INSERT OR UPDATE ON property_photo_candidates
  FOR EACH ROW
  EXECUTE FUNCTION property_photo_candidates_guard();

-- ---------------------------------------------------------------------------
-- Audit, into audit_log from 010.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION property_photo_candidates_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  action_name text;
BEGIN
  IF TG_OP = 'UPDATE' AND (to_jsonb(OLD) - 'updated_at') = (to_jsonb(NEW) - 'updated_at') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    action_name := 'insert';
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    action_name := 'status_change';
  ELSE
    action_name := 'update';
  END IF;

  INSERT INTO public.audit_log (table_name, row_id, action, old, new, actor)
  VALUES (
    'property_photo_candidates',
    NEW.id,
    action_name,
    CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END,
    to_jsonb(NEW),
    public.request_user_id()
  );
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION property_photo_candidates_audit() IS
  'Writes audit_log for candidate inserts, edits, and decisions. SECURITY DEFINER so service_role does not need INSERT on audit_log.';

CREATE TRIGGER property_photo_candidates_audit
  AFTER INSERT OR UPDATE ON property_photo_candidates
  FOR EACH ROW
  EXECUTE FUNCTION property_photo_candidates_audit();

-- ---------------------------------------------------------------------------
-- Decision functions
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION approve_property_photo(
  p_id uuid,
  p_allow_flagged boolean DEFAULT false,
  p_sort_order integer DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  via text;
  photo public.property_photo_candidates%ROWTYPE;
  path text;
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'approve_property_photo requires an id'
      USING ERRCODE = '22023';
  END IF;
  via := public.property_photo_require_decider();

  SELECT * INTO photo
  FROM public.property_photo_candidates
  WHERE id = p_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'photo % not found', p_id
      USING ERRCODE = 'P0002';
  END IF;
  IF photo.status = 'approved' THEN
    RETURN photo.public_path;
  END IF;
  IF photo.blur_required AND NOT COALESCE(p_allow_flagged, false) THEN
    RAISE EXCEPTION 'photo % shows faces or license plates; blur it, or pass p_allow_flagged => true', p_id
      USING ERRCODE = '22023';
  END IF;

  path := 'properties/' || photo.property_id::text || '/' || photo.sha256 || '.jpg';

  UPDATE public.property_photo_candidates
  SET
    status = 'approved',
    rejected_reason = NULL,
    decided_at = clock_timestamp(),
    decided_by = CASE WHEN via = 'admin' THEN public.request_user_id() END,
    decided_via = via,
    decision_note = p_note,
    public_path = path,
    sort_order = COALESCE(p_sort_order, sort_order)
  WHERE id = p_id;

  RETURN path;
END;
$$;

COMMENT ON FUNCTION approve_property_photo(uuid, boolean, integer, text) IS
  'Approves a pending or rejected photo and returns its object name in property-images. The photo is still not public until the file is uploaded and mark_property_photo_published runs. Admin (is_admin()) or database owner only. Refuses blur_required unless p_allow_flagged.';

CREATE OR REPLACE FUNCTION reject_property_photo(
  p_id uuid,
  p_reason text DEFAULT 'or',
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  via text;
  photo public.property_photo_candidates%ROWTYPE;
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'reject_property_photo requires an id'
      USING ERRCODE = '22023';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'reject_property_photo requires a reason'
      USING ERRCODE = '22023';
  END IF;
  via := public.property_photo_require_decider();

  SELECT * INTO photo
  FROM public.property_photo_candidates
  WHERE id = p_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'photo % not found', p_id
      USING ERRCODE = 'P0002';
  END IF;

  -- A cover that is withdrawn also leaves the listing's main image.
  IF photo.is_cover AND photo.public_path IS NOT NULL THEN
    UPDATE public.properties
    SET
      image_url = NULL,
      image_source = NULL,
      image_is_illustrative = false,
      image_captured_at = NULL
    WHERE id = photo.property_id
      AND image_url LIKE '%/' || photo.public_path;
  END IF;

  -- public_path stays so the script can delete the published file.
  UPDATE public.property_photo_candidates
  SET
    status = 'rejected',
    rejected_reason = p_reason,
    decided_at = clock_timestamp(),
    decided_by = CASE WHEN via = 'admin' THEN public.request_user_id() END,
    decided_via = via,
    decision_note = p_note,
    is_cover = false,
    published_at = NULL
  WHERE id = p_id;

  RETURN p_id;
END;
$$;

COMMENT ON FUNCTION reject_property_photo(uuid, text, text) IS
  'Rejects a photo, including one that was approved, and takes it off property_photos_public. Clears properties.image_url when it was the cover. public_path is kept so the script can delete the file from property-images. Admin or database owner only.';

-- Called by the script after it uploads the cleaned file (EXIF removed) to
-- property-images at public_path. service_role may call it: it publishes only
-- what Or already approved, and only when the object exists.
CREATE OR REPLACE FUNCTION mark_property_photo_published(p_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  photo public.property_photo_candidates%ROWTYPE;
  uploaded boolean;
  stamp timestamptz;
BEGIN
  SELECT * INTO photo
  FROM public.property_photo_candidates
  WHERE id = p_id
  FOR UPDATE;
  IF NOT FOUND OR photo.status <> 'approved' THEN
    RAISE EXCEPTION 'photo % is not approved', p_id
      USING ERRCODE = '42501';
  END IF;
  IF photo.published_at IS NOT NULL THEN
    RETURN photo.published_at;
  END IF;

  IF to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = $1 AND name = $2)'
      INTO uploaded
      USING 'property-images', photo.public_path;
    IF NOT uploaded THEN
      RAISE EXCEPTION 'upload % to property-images before publishing', photo.public_path
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  stamp := clock_timestamp();
  UPDATE public.property_photo_candidates
  SET published_at = stamp
  WHERE id = p_id;
  RETURN stamp;
END;
$$;

COMMENT ON FUNCTION mark_property_photo_published(uuid) IS
  'Sets published_at on an approved photo once its file exists in property-images at public_path. Execute: service_role and authenticated admins via the owner. Does not approve anything.';

CREATE OR REPLACE FUNCTION set_property_cover_photo(p_id uuid, p_image_url text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  photo public.property_photo_candidates%ROWTYPE;
  captured date;
BEGIN
  PERFORM public.property_photo_require_decider();

  SELECT * INTO photo
  FROM public.property_photo_candidates
  WHERE id = p_id
  FOR UPDATE;
  IF NOT FOUND OR photo.status <> 'approved' OR photo.published_at IS NULL THEN
    RAISE EXCEPTION 'photo % is not approved and published', p_id
      USING ERRCODE = '42501';
  END IF;
  IF p_image_url IS NULL
     OR p_image_url !~ '^https://'
     OR right(p_image_url, length('/property-images/' || photo.public_path))
        <> '/property-images/' || photo.public_path
  THEN
    RAISE EXCEPTION 'p_image_url must be the https URL of property-images/%', photo.public_path
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.property_photo_candidates
  SET is_cover = false
  WHERE property_id = photo.property_id
    AND is_cover
    AND id <> p_id;
  UPDATE public.property_photo_candidates
  SET is_cover = true
  WHERE id = p_id;

  SELECT d.document_date INTO captured
  FROM public.property_documents AS d
  WHERE d.id = photo.source_document_id;

  -- Runs as the owner, so properties_guard_publication (016) applies its
  -- owner path: the change is written, not turned into a proposal.
  UPDATE public.properties
  SET
    image_url = p_image_url,
    image_source = 'uploaded',
    image_is_illustrative = false,
    image_captured_at = captured
  WHERE id = photo.property_id;

  RETURN p_id;
END;
$$;

COMMENT ON FUNCTION set_property_cover_photo(uuid, text) IS
  'Makes an approved, published photo the listing cover and copies its public URL into properties.image_url (image_source uploaded, not illustrative). Admin or database owner only.';

REVOKE ALL ON FUNCTION property_photo_caller_is_api() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION property_photo_require_decider() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION property_photo_candidates_guard() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION property_photo_candidates_audit() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION approve_property_photo(uuid, boolean, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION reject_property_photo(uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION mark_property_photo_published(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION set_property_cover_photo(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- Trigger functions run with the writer's EXECUTE right.
GRANT EXECUTE ON FUNCTION property_photo_candidates_guard() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION property_photo_candidates_audit() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION approve_property_photo(uuid, boolean, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION reject_property_photo(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION set_property_cover_photo(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION mark_property_photo_published(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Privileges and row security
-- ---------------------------------------------------------------------------

ALTER TABLE property_document_photo_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_photo_candidates ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON property_document_photo_scans FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON property_photo_candidates FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON property_document_photo_scans TO service_role;
GRANT SELECT, INSERT, UPDATE ON property_photo_candidates TO service_role;
GRANT SELECT ON property_document_photo_scans TO authenticated;
GRANT SELECT ON property_photo_candidates TO authenticated;

CREATE POLICY property_document_photo_scans_service_all
  ON property_document_photo_scans
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY property_document_photo_scans_admin_select
  ON property_document_photo_scans
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY property_photo_candidates_service_all
  ON property_photo_candidates
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY property_photo_candidates_admin_select
  ON property_photo_candidates
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- Public view. Owner rights, like property_documents_public (012): anon has no
-- SELECT on the base table. The WHERE clause is the filter.
-- ---------------------------------------------------------------------------

CREATE VIEW property_photos_public
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  c.id,
  c.property_id,
  c.public_path,
  c.classification,
  c.subject,
  c.width,
  c.height,
  c.is_cover,
  c.sort_order,
  c.published_at
FROM property_photo_candidates AS c
INNER JOIN properties AS p ON c.property_id = p.id
WHERE
  c.status = 'approved'
  AND c.published_at IS NOT NULL
  AND c.public_path IS NOT NULL
  AND public.property_document_row_is_public(true, p.status, p.is_archived);

COMMENT ON VIEW property_photos_public IS
  'Approved photos whose file is uploaded, on an active, unarchived listing. public_path is the object name in the public property-images bucket. No source document, page, bbox, hash, flags, classifier, or decision columns. security_barrier and security_invoker = false.';

REVOKE ALL ON property_photos_public FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON property_photos_public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Storage. property-documents gets the new mime types. A new private bucket
-- holds candidate files. Skipped when Storage is absent or the role cannot
-- write it, so the tables above still commit. No anon policy.
-- ---------------------------------------------------------------------------

DO $bucket$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not available; photo buckets were not changed';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public)
  VALUES ('property-photo-candidates', 'property-photo-candidates', false)
  ON CONFLICT (id) DO UPDATE
    SET public = false,
        name = EXCLUDED.name;

  BEGIN
    UPDATE storage.buckets
    SET allowed_mime_types = ARRAY[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/heic'
    ]::text[]
    WHERE id = 'property-documents';

    UPDATE storage.buckets
    SET
      file_size_limit = 15728640,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
    WHERE id = 'property-photo-candidates';
  EXCEPTION
    WHEN undefined_column THEN
      RAISE NOTICE 'storage.buckets has no size or mime columns; bucket limits were not stored';
  END;

  DROP POLICY IF EXISTS property_photo_candidates_service_all ON storage.objects;
  CREATE POLICY property_photo_candidates_service_all
    ON storage.objects
    FOR ALL
    TO service_role
    USING (
      bucket_id = 'property-photo-candidates'
      AND public.property_document_object_name_ok(name)
    )
    WITH CHECK (
      bucket_id = 'property-photo-candidates'
      AND public.property_document_object_name_ok(name)
    );

  DROP POLICY IF EXISTS property_photo_candidates_admin_read ON storage.objects;
  CREATE POLICY property_photo_candidates_admin_read
    ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
      bucket_id = 'property-photo-candidates'
      AND public.is_admin()
      AND public.property_document_object_name_ok(name)
    );
EXCEPTION
  WHEN insufficient_privilege OR undefined_column OR undefined_table OR not_null_violation THEN
    RAISE NOTICE 'photo buckets were not changed (%). Create a private bucket property-photo-candidates. Do not mark it public. Add no anon policy. Allow service_role, and authenticated SELECT only when is_admin(), for object names properties/<uuid>/<file>. Add DOCX and image types to property-documents.', SQLERRM;
END
$bucket$;

-- ---------------------------------------------------------------------------
-- Rollback (not applied). The migrate runner has no down migrations.
-- Run by hand, as the owner, only when nothing depends on 017.
-- Delete candidate rows and photo documents first, or the 012 checks fail.
--
-- BEGIN;
-- DROP POLICY IF EXISTS property_photo_candidates_admin_read ON storage.objects;
-- DROP POLICY IF EXISTS property_photo_candidates_service_all ON storage.objects;
-- DELETE FROM storage.objects WHERE bucket_id = 'property-photo-candidates';
-- DELETE FROM storage.buckets WHERE id = 'property-photo-candidates';
-- DROP VIEW IF EXISTS property_photos_public;
-- DROP FUNCTION IF EXISTS set_property_cover_photo(uuid, text);
-- DROP FUNCTION IF EXISTS mark_property_photo_published(uuid);
-- DROP FUNCTION IF EXISTS reject_property_photo(uuid, text, text);
-- DROP FUNCTION IF EXISTS approve_property_photo(uuid, boolean, integer, text);
-- DROP TABLE IF EXISTS property_photo_candidates;
-- DROP TABLE IF EXISTS property_document_photo_scans;
-- DROP FUNCTION IF EXISTS property_photo_candidates_audit();
-- DROP FUNCTION IF EXISTS property_photo_candidates_guard();
-- DROP FUNCTION IF EXISTS property_photo_require_decider();
-- DROP FUNCTION IF EXISTS property_photo_caller_is_api();
-- ALTER TABLE property_documents DROP CONSTRAINT property_documents_id_property_key;
-- ALTER TABLE property_documents DROP CONSTRAINT property_documents_image_not_published;
-- (restore the 012 mime_type and doc_type checks and the bucket mime list)
-- DELETE FROM schema_migrations WHERE version = '017_property_photos.sql';
-- COMMIT;
-- ---------------------------------------------------------------------------
