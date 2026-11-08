-- Structured facts taken from an appraisal (שומת מקרקעין) or a tender document.
-- Design: docs/appraisal-facts.md. Apply after 018_geocode_cache.sql (filename order).
--
-- Every appraisal names a different set of things. The stable, frequently
-- filtered facts get typed columns. Everything else goes into two jsonb lists:
--   checks  [{ "group", "label", "status": yes|no|unknown, "page" }]
--           finishes and features that are present, absent, or not stated.
--   extras  [{ "group", "label", "value", "page" }]
--           anything specific to one appraisal (easement, plan in preparation).
-- A fact moves from extras to a typed column only when the site needs to
-- filter, sort, or alert on it.
--
-- Publication is automatic. An extractor model writes a pending row; a second,
-- different model (the verifier) checks it against the document and the
-- pipeline calls auto_approve_property_appraisal_facts or
-- auto_reject_property_appraisal_facts as service_role. No person approves.
-- The database enforces the guard rails: a row is approved only through those
-- functions, only with a verifier report whose result is "pass", and only when
-- the verifier is not the extractor. Nothing reaches anon until it is approved,
-- and anon reads property_appraisal_facts_public only. Approving a row
-- supersedes the property's previously approved row.
--
-- approve_/reject_property_appraisal_facts stay as an override for the owner or
-- an admin (pull bad data off the site, or force a fix). They are not part of
-- the normal flow.
--
-- Not touched: properties, property_documents, and every 012-018 view, policy,
-- and function.

-- ---------------------------------------------------------------------------
-- jsonb shape checks. IMMUTABLE so CHECK constraints can call them.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION appraisal_fact_page_ok(p_value jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p_value IS NULL
    OR jsonb_typeof(p_value) = 'null'
    OR (jsonb_typeof(p_value) = 'number' AND p_value::numeric = trunc(p_value::numeric)
        AND p_value::numeric BETWEEN 1 AND 500);
$$;

CREATE OR REPLACE FUNCTION appraisal_fact_text_ok(p_value jsonb, p_max integer, p_required boolean)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN NOT p_required
    WHEN jsonb_typeof(p_value) <> 'string' THEN false
    ELSE length(btrim(p_value #>> '{}')) > 0 AND length(p_value #>> '{}') <= p_max
  END;
$$;

CREATE OR REPLACE FUNCTION appraisal_checks_ok(p_checks jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_typeof(p_checks) = 'array'
    AND jsonb_array_length(p_checks) <= 100
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(p_checks) AS item
      WHERE jsonb_typeof(item) <> 'object'
        OR NOT (item ?& ARRAY['label', 'status'])
        OR EXISTS (
          SELECT 1 FROM jsonb_object_keys(item) AS k
          WHERE k NOT IN ('group', 'label', 'status', 'page')
        )
        OR NOT public.appraisal_fact_text_ok(item -> 'label', 80, true)
        OR NOT public.appraisal_fact_text_ok(item -> 'group', 40, false)
        OR (item ->> 'status') IS NULL
        OR (item ->> 'status') NOT IN ('yes', 'no', 'unknown')
        OR NOT public.appraisal_fact_page_ok(item -> 'page')
    );
$$;

CREATE OR REPLACE FUNCTION appraisal_extras_ok(p_extras jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_typeof(p_extras) = 'array'
    AND jsonb_array_length(p_extras) <= 100
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(p_extras) AS item
      WHERE jsonb_typeof(item) <> 'object'
        OR NOT (item ?& ARRAY['label', 'value'])
        OR EXISTS (
          SELECT 1 FROM jsonb_object_keys(item) AS k
          WHERE k NOT IN ('group', 'label', 'value', 'page')
        )
        OR NOT public.appraisal_fact_text_ok(item -> 'label', 80, true)
        OR NOT public.appraisal_fact_text_ok(item -> 'value', 400, true)
        OR NOT public.appraisal_fact_text_ok(item -> 'group', 40, false)
        OR NOT public.appraisal_fact_page_ok(item -> 'page')
    );
$$;

-- field_sources maps a typed column name to the page it came from: {"floor": 6}.
CREATE OR REPLACE FUNCTION appraisal_field_sources_ok(p_sources jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_typeof(p_sources) = 'object'
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_each(p_sources) AS e(key, value)
      WHERE e.key !~ '^[a-z][a-z0-9_]{0,40}$'
        OR jsonb_typeof(e.value) <> 'number'
        OR NOT public.appraisal_fact_page_ok(e.value)
    );
$$;

COMMENT ON FUNCTION appraisal_checks_ok(jsonb) IS
  'True for an array (max 100) of {label (1-80 chars), status yes|no|unknown, group? (max 40), page? (1-500)} with no other keys.';
COMMENT ON FUNCTION appraisal_extras_ok(jsonb) IS
  'True for an array (max 100) of {label (1-80 chars), value (1-400 chars), group? (max 40), page? (1-500)} with no other keys.';
COMMENT ON FUNCTION appraisal_field_sources_ok(jsonb) IS
  'True for an object mapping a snake_case column name to a page number 1-500.';

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

CREATE TABLE property_appraisal_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE CASCADE,
  source_document_id uuid NOT NULL,
  extractor text NOT NULL,
  extractor_version text NOT NULL,

  -- The appraisal itself
  appraisal_date date,
  appraised_value numeric(14, 2),

  -- Occupancy: decisive in a receivership sale (an occupied flat means eviction).
  occupancy text,

  -- The apartment
  floor smallint,
  building_floors smallint,
  building_units smallint,
  rooms numeric(3, 1),
  registered_area_sqm numeric(7, 2),
  gross_area_sqm numeric(7, 2),
  aspects text[],
  building_position text,
  finish_level text,
  parking_spaces smallint,
  parking_area_sqm numeric(6, 2),
  storage_area_sqm numeric(6, 2),

  -- The building
  year_built smallint,
  tama38_year smallint,
  has_elevator boolean,

  -- Legal and permits. Null means the document did not say.
  has_mortgage boolean,
  has_registry_notes boolean,
  has_building_violations boolean,
  completion_certificate_year smallint,

  checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  extras jsonb NOT NULL DEFAULT '[]'::jsonb,
  field_sources jsonb NOT NULL DEFAULT '{}'::jsonb,

  verifier text,
  verifier_version text,
  verification jsonb,
  verified_at timestamptz,

  status text NOT NULL DEFAULT 'pending',
  rejected_reason text,
  decided_at timestamptz,
  decided_by uuid,
  decided_via text,
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT property_appraisal_facts_source_fkey
    FOREIGN KEY (source_document_id, property_id)
    REFERENCES property_documents (id, property_id) ON DELETE CASCADE,
  CONSTRAINT property_appraisal_facts_document_version_key UNIQUE (source_document_id, extractor_version),
  CONSTRAINT property_appraisal_facts_extractor_check CHECK (
    length(btrim(extractor)) > 0 AND length(extractor) <= 80
  ),
  CONSTRAINT property_appraisal_facts_extractor_version_check CHECK (
    length(btrim(extractor_version)) > 0 AND length(extractor_version) <= 40
  ),
  CONSTRAINT property_appraisal_facts_value_check CHECK (
    appraised_value IS NULL OR (appraised_value > 0 AND appraised_value < 1000000000)
  ),
  CONSTRAINT property_appraisal_facts_occupancy_check CHECK (
    occupancy IS NULL OR occupancy IN ('vacant', 'occupied', 'partial')
  ),
  CONSTRAINT property_appraisal_facts_floor_check CHECK (
    (floor IS NULL OR floor BETWEEN -5 AND 120)
    AND (building_floors IS NULL OR building_floors BETWEEN 1 AND 120)
    AND (floor IS NULL OR building_floors IS NULL OR floor <= building_floors)
    AND (building_units IS NULL OR building_units BETWEEN 1 AND 2000)
  ),
  CONSTRAINT property_appraisal_facts_rooms_check CHECK (
    rooms IS NULL OR (rooms > 0 AND rooms <= 30 AND rooms * 2 = trunc(rooms * 2))
  ),
  CONSTRAINT property_appraisal_facts_area_check CHECK (
    (registered_area_sqm IS NULL OR registered_area_sqm BETWEEN 1 AND 100000)
    AND (gross_area_sqm IS NULL OR gross_area_sqm BETWEEN 1 AND 100000)
    AND (parking_area_sqm IS NULL OR parking_area_sqm BETWEEN 0 AND 10000)
    AND (storage_area_sqm IS NULL OR storage_area_sqm BETWEEN 0 AND 10000)
    AND (parking_spaces IS NULL OR parking_spaces BETWEEN 0 AND 50)
  ),
  CONSTRAINT property_appraisal_facts_aspects_check CHECK (
    aspects IS NULL OR (
      cardinality(aspects) BETWEEN 1 AND 4
      AND aspects <@ ARRAY['north', 'south', 'east', 'west']::text[]
    )
  ),
  CONSTRAINT property_appraisal_facts_position_check CHECK (
    building_position IS NULL OR building_position IN ('front', 'rear', 'side')
  ),
  CONSTRAINT property_appraisal_facts_finish_check CHECK (
    finish_level IS NULL OR finish_level IN ('renovated', 'standard', 'needs_renovation', 'shell')
  ),
  CONSTRAINT property_appraisal_facts_years_check CHECK (
    (year_built IS NULL OR year_built BETWEEN 1800 AND 2100)
    AND (tama38_year IS NULL OR tama38_year BETWEEN 2005 AND 2100)
    AND (completion_certificate_year IS NULL OR completion_certificate_year BETWEEN 1900 AND 2100)
  ),
  CONSTRAINT property_appraisal_facts_checks_check CHECK (public.appraisal_checks_ok(checks)),
  CONSTRAINT property_appraisal_facts_extras_check CHECK (public.appraisal_extras_ok(extras)),
  CONSTRAINT property_appraisal_facts_sources_check CHECK (public.appraisal_field_sources_ok(field_sources)),
  CONSTRAINT property_appraisal_facts_status_check CHECK (
    status IN ('pending', 'approved', 'rejected', 'superseded')
  ),
  CONSTRAINT property_appraisal_facts_decided_via_check CHECK (
    decided_via IS NULL OR decided_via IN ('auto', 'admin', 'owner')
  ),
  CONSTRAINT property_appraisal_facts_verifier_check CHECK (
    (verifier IS NULL OR (length(btrim(verifier)) > 0 AND length(verifier) <= 80))
    AND (verifier_version IS NULL OR (length(btrim(verifier_version)) > 0 AND length(verifier_version) <= 40))
    AND (verification IS NULL OR jsonb_typeof(verification) = 'object')
  ),
  -- An automatic decision needs a verification by a different model.
  CONSTRAINT property_appraisal_facts_auto_check CHECK (
    decided_via IS DISTINCT FROM 'auto'
    OR (
      verifier IS NOT NULL AND verifier_version IS NOT NULL
      AND verification IS NOT NULL AND verified_at IS NOT NULL
      AND verifier <> extractor
      AND (status = 'rejected' OR verification ->> 'result' = 'pass')
    )
  ),
  CONSTRAINT property_appraisal_facts_decision_check CHECK (
    (status = 'pending' AND decided_at IS NULL AND decided_via IS NULL AND rejected_reason IS NULL)
    OR (status IN ('approved', 'superseded') AND decided_at IS NOT NULL AND decided_via IS NOT NULL
      AND rejected_reason IS NULL)
    OR (status = 'rejected' AND decided_at IS NOT NULL AND decided_via IS NOT NULL
      AND rejected_reason IS NOT NULL AND length(btrim(rejected_reason)) > 0)
  ),
  CONSTRAINT property_appraisal_facts_note_check CHECK (
    decision_note IS NULL OR length(decision_note) <= 500
  )
);

COMMENT ON TABLE property_appraisal_facts IS
  'Facts extracted from one appraisal or tender document (property_documents). Private. Pending until a verifier model passes it (auto_approve_property_appraisal_facts) or the owner or an admin overrides. At most one approved row per property. anon reads property_appraisal_facts_public only. Design: docs/appraisal-facts.md.';
COMMENT ON COLUMN property_appraisal_facts.extractor IS
  'Who extracted: bobo-manual, or a model id such as anthropic/claude-sonnet.';
COMMENT ON COLUMN property_appraisal_facts.verifier IS
  'Model that checked the extraction against the document. Must differ from extractor for an automatic decision.';
COMMENT ON COLUMN property_appraisal_facts.verification IS
  'Verifier report: {"result": "pass" | "fail", "checked": [...], "disagreements": [...], ...}. Automatic approval requires result pass.';
COMMENT ON COLUMN property_appraisal_facts.occupancy IS
  'vacant, occupied, or partial. Null when the document does not say; the site shows "not stated".';
COMMENT ON COLUMN property_appraisal_facts.aspects IS
  'Air directions (כיווני אוויר): north, south, east, west.';
COMMENT ON COLUMN property_appraisal_facts.building_position IS
  'front (חזית), rear (עורף), or side.';
COMMENT ON COLUMN property_appraisal_facts.checks IS
  'Finishes and features: [{group?, label, status yes|no|unknown, page?}]. See appraisal_checks_ok.';
COMMENT ON COLUMN property_appraisal_facts.extras IS
  'Facts specific to this document: [{group?, label, value, page?}]. See appraisal_extras_ok.';
COMMENT ON COLUMN property_appraisal_facts.field_sources IS
  'Page of each typed column in the source document: {"floor": 6, "occupancy": 2}.';

CREATE UNIQUE INDEX property_appraisal_facts_one_approved_idx
  ON property_appraisal_facts (property_id)
  WHERE status = 'approved';
CREATE INDEX property_appraisal_facts_queue_idx
  ON property_appraisal_facts (property_id, created_at)
  WHERE status = 'pending';
CREATE INDEX property_appraisal_facts_source_idx
  ON property_appraisal_facts (source_document_id);

-- ---------------------------------------------------------------------------
-- Caller check. Same rule as property_photo_require_decider (017), with its
-- own message.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION appraisal_facts_require_decider()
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
  RAISE EXCEPTION 'appraisal fact decisions require an admin or the database owner'
    USING ERRCODE = '42501';
END;
$$;

-- ---------------------------------------------------------------------------
-- Write guard. API writers insert pending rows and edit them while pending.
-- They cannot decide, and cannot touch a decided row.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION property_appraisal_facts_guard()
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
    IF api_writer AND (
      NEW.status <> 'pending' OR NEW.decided_at IS NOT NULL OR NEW.decided_by IS NOT NULL
      OR NEW.decided_via IS NOT NULL OR NEW.verifier IS NOT NULL OR NEW.verification IS NOT NULL
      OR NEW.verified_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION '% can only insert pending appraisal facts', writer
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NOT api_writer THEN
    RETURN NEW;
  END IF;

  IF NEW.property_id IS DISTINCT FROM OLD.property_id
     OR NEW.source_document_id IS DISTINCT FROM OLD.source_document_id
  THEN
    RAISE EXCEPTION 'property_id and source_document_id cannot change'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
     OR NEW.decided_by IS DISTINCT FROM OLD.decided_by
     OR NEW.decided_via IS DISTINCT FROM OLD.decided_via
     OR NEW.rejected_reason IS DISTINCT FROM OLD.rejected_reason
     OR NEW.decision_note IS DISTINCT FROM OLD.decision_note
     OR NEW.verifier IS DISTINCT FROM OLD.verifier
     OR NEW.verifier_version IS DISTINCT FROM OLD.verifier_version
     OR NEW.verification IS DISTINCT FROM OLD.verification
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
  THEN
    RAISE EXCEPTION '% cannot change an appraisal decision; use auto_approve_property_appraisal_facts() or auto_reject_property_appraisal_facts()', writer
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION '% cannot edit decided appraisal facts', writer
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER property_appraisal_facts_guard
  BEFORE INSERT OR UPDATE ON property_appraisal_facts
  FOR EACH ROW
  EXECUTE FUNCTION property_appraisal_facts_guard();

CREATE OR REPLACE FUNCTION property_appraisal_facts_audit()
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
    'property_appraisal_facts',
    NEW.id,
    action_name,
    CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END,
    to_jsonb(NEW),
    public.request_user_id()
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER property_appraisal_facts_audit
  AFTER INSERT OR UPDATE ON property_appraisal_facts
  FOR EACH ROW
  EXECUTE FUNCTION property_appraisal_facts_audit();

-- ---------------------------------------------------------------------------
-- Decision functions
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION approve_property_appraisal_facts(p_id uuid, p_note text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  via text;
  facts public.property_appraisal_facts%ROWTYPE;
  stamp timestamptz := clock_timestamp();
  actor uuid;
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'approve_property_appraisal_facts requires an id'
      USING ERRCODE = '22023';
  END IF;
  via := public.appraisal_facts_require_decider();
  actor := CASE WHEN via = 'admin' THEN public.request_user_id() END;

  SELECT * INTO facts
  FROM public.property_appraisal_facts
  WHERE id = p_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'appraisal facts % not found', p_id
      USING ERRCODE = 'P0002';
  END IF;
  IF facts.status = 'approved' THEN
    RETURN p_id;
  END IF;

  UPDATE public.property_appraisal_facts
  SET status = 'superseded'
  WHERE property_id = facts.property_id
    AND status = 'approved';

  UPDATE public.property_appraisal_facts
  SET
    status = 'approved',
    rejected_reason = NULL,
    decided_at = stamp,
    decided_by = actor,
    decided_via = via,
    decision_note = p_note
  WHERE id = p_id;

  RETURN p_id;
END;
$$;

COMMENT ON FUNCTION approve_property_appraisal_facts(uuid, text) IS
  'Override: approves pending, rejected, or superseded facts and supersedes the property''s previously approved row. Admin (is_admin()) or database owner only. The normal flow is auto_approve_property_appraisal_facts.';

CREATE OR REPLACE FUNCTION reject_property_appraisal_facts(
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
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'reject_property_appraisal_facts requires an id'
      USING ERRCODE = '22023';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'reject_property_appraisal_facts requires a reason'
      USING ERRCODE = '22023';
  END IF;
  via := public.appraisal_facts_require_decider();

  UPDATE public.property_appraisal_facts
  SET
    status = 'rejected',
    rejected_reason = p_reason,
    decided_at = clock_timestamp(),
    decided_by = CASE WHEN via = 'admin' THEN public.request_user_id() END,
    decided_via = via,
    decision_note = p_note
  WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'appraisal facts % not found', p_id
      USING ERRCODE = 'P0002';
  END IF;
  RETURN p_id;
END;
$$;

COMMENT ON FUNCTION reject_property_appraisal_facts(uuid, text, text) IS
  'Override: rejects facts, including approved ones, which takes them off property_appraisal_facts_public. Admin or database owner only.';

-- Automatic decisions. service_role (the pipeline) calls these after the
-- verifier model has checked the pending row against the document.

CREATE OR REPLACE FUNCTION auto_decide_property_appraisal_facts(
  p_id uuid,
  p_approve boolean,
  p_verifier text,
  p_verifier_version text,
  p_report jsonb,
  p_reason text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  facts public.property_appraisal_facts%ROWTYPE;
  stamp timestamptz := clock_timestamp();
BEGIN
  IF p_id IS NULL OR p_verifier IS NULL OR p_verifier_version IS NULL OR p_report IS NULL THEN
    RAISE EXCEPTION 'an automatic decision requires an id, verifier, verifier version, and report'
      USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_report) <> 'object' THEN
    RAISE EXCEPTION 'the verifier report must be a json object'
      USING ERRCODE = '22023';
  END IF;
  IF p_approve AND p_report ->> 'result' IS DISTINCT FROM 'pass' THEN
    RAISE EXCEPTION 'automatic approval requires a verifier report with result pass'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO facts
  FROM public.property_appraisal_facts
  WHERE id = p_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'appraisal facts % not found', p_id
      USING ERRCODE = 'P0002';
  END IF;
  IF facts.status <> 'pending' THEN
    RAISE EXCEPTION 'appraisal facts % are already %', p_id, facts.status
      USING ERRCODE = '55000';
  END IF;
  IF btrim(p_verifier) = facts.extractor THEN
    RAISE EXCEPTION 'the verifier must be a different model from the extractor (%)', facts.extractor
      USING ERRCODE = '22023';
  END IF;

  IF p_approve THEN
    UPDATE public.property_appraisal_facts
    SET status = 'superseded'
    WHERE property_id = facts.property_id
      AND status = 'approved';
  END IF;

  UPDATE public.property_appraisal_facts
  SET
    status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
    rejected_reason = CASE WHEN p_approve THEN NULL ELSE COALESCE(NULLIF(btrim(p_reason), ''), 'verification_failed') END,
    verifier = btrim(p_verifier),
    verifier_version = btrim(p_verifier_version),
    verification = p_report,
    verified_at = stamp,
    decided_at = stamp,
    decided_by = NULL,
    decided_via = 'auto'
  WHERE id = p_id;

  RETURN CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;
END;
$$;

CREATE OR REPLACE FUNCTION auto_approve_property_appraisal_facts(
  p_id uuid,
  p_verifier text,
  p_verifier_version text,
  p_report jsonb
)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.auto_decide_property_appraisal_facts(p_id, true, p_verifier, p_verifier_version, p_report, NULL);
$$;

CREATE OR REPLACE FUNCTION auto_reject_property_appraisal_facts(
  p_id uuid,
  p_verifier text,
  p_verifier_version text,
  p_report jsonb,
  p_reason text DEFAULT 'verification_failed'
)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.auto_decide_property_appraisal_facts(p_id, false, p_verifier, p_verifier_version, p_report, p_reason);
$$;

COMMENT ON FUNCTION auto_approve_property_appraisal_facts(uuid, text, text, jsonb) IS
  'Publishes a pending row after a verifier model (different from the extractor) passed it. Requires report.result = pass. Supersedes the previous approved row. service_role only.';
COMMENT ON FUNCTION auto_reject_property_appraisal_facts(uuid, text, text, jsonb, text) IS
  'Rejects a pending row the verifier did not pass, keeping the report. The pipeline may extract again with a new extractor_version. service_role only.';

REVOKE ALL ON FUNCTION auto_decide_property_appraisal_facts(uuid, boolean, text, text, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION auto_approve_property_appraisal_facts(uuid, text, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION auto_reject_property_appraisal_facts(uuid, text, text, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auto_approve_property_appraisal_facts(uuid, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION auto_reject_property_appraisal_facts(uuid, text, text, jsonb, text) TO service_role;

REVOKE ALL ON FUNCTION appraisal_facts_require_decider() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION property_appraisal_facts_guard() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION property_appraisal_facts_audit() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION approve_property_appraisal_facts(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION reject_property_appraisal_facts(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION property_appraisal_facts_guard() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION property_appraisal_facts_audit() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION approve_property_appraisal_facts(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION reject_property_appraisal_facts(uuid, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Privileges and row security
-- ---------------------------------------------------------------------------

ALTER TABLE property_appraisal_facts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON property_appraisal_facts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON property_appraisal_facts TO service_role;
GRANT SELECT ON property_appraisal_facts TO authenticated;

CREATE POLICY property_appraisal_facts_service_all
  ON property_appraisal_facts
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY property_appraisal_facts_admin_select
  ON property_appraisal_facts
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- Public view. Owner rights, like property_photos_public (017).
-- No source document id, extractor, or decision columns.
-- ---------------------------------------------------------------------------

CREATE VIEW property_appraisal_facts_public
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  f.property_id,
  f.appraisal_date,
  f.appraised_value,
  f.occupancy,
  f.floor,
  f.building_floors,
  f.building_units,
  f.rooms,
  f.registered_area_sqm,
  f.gross_area_sqm,
  f.aspects,
  f.building_position,
  f.finish_level,
  f.parking_spaces,
  f.parking_area_sqm,
  f.storage_area_sqm,
  f.year_built,
  f.tama38_year,
  f.has_elevator,
  f.has_mortgage,
  f.has_registry_notes,
  f.has_building_violations,
  f.completion_certificate_year,
  f.checks,
  f.extras,
  f.field_sources,
  f.decided_at AS approved_at
FROM property_appraisal_facts AS f
INNER JOIN properties AS p ON f.property_id = p.id
WHERE
  f.status = 'approved'
  AND public.property_document_row_is_public(true, p.status, p.is_archived);

COMMENT ON VIEW property_appraisal_facts_public IS
  'The approved appraisal facts of an active, unarchived listing (at most one row per property). security_barrier and security_invoker = false.';

REVOKE ALL ON property_appraisal_facts_public FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON property_appraisal_facts_public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Rollback (not applied). Run by hand, as the owner.
--
-- BEGIN;
-- DROP VIEW IF EXISTS property_appraisal_facts_public;
-- DROP FUNCTION IF EXISTS auto_reject_property_appraisal_facts(uuid, text, text, jsonb, text);
-- DROP FUNCTION IF EXISTS auto_approve_property_appraisal_facts(uuid, text, text, jsonb);
-- DROP FUNCTION IF EXISTS auto_decide_property_appraisal_facts(uuid, boolean, text, text, jsonb, text);
-- DROP FUNCTION IF EXISTS reject_property_appraisal_facts(uuid, text, text);
-- DROP FUNCTION IF EXISTS approve_property_appraisal_facts(uuid, text);
-- DROP TABLE IF EXISTS property_appraisal_facts;
-- DROP FUNCTION IF EXISTS property_appraisal_facts_audit();
-- DROP FUNCTION IF EXISTS property_appraisal_facts_guard();
-- DROP FUNCTION IF EXISTS appraisal_facts_require_decider();
-- DROP FUNCTION IF EXISTS appraisal_field_sources_ok(jsonb);
-- DROP FUNCTION IF EXISTS appraisal_extras_ok(jsonb);
-- DROP FUNCTION IF EXISTS appraisal_checks_ok(jsonb);
-- DROP FUNCTION IF EXISTS appraisal_fact_text_ok(jsonb, integer, boolean);
-- DROP FUNCTION IF EXISTS appraisal_fact_page_ok(jsonb);
-- DELETE FROM schema_migrations WHERE version = '019_property_appraisal_facts.sql';
-- COMMIT;
-- ---------------------------------------------------------------------------
