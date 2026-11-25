-- Regions and municipalities from CBS / Appraisers' Association boundaries (docs/regions.md).
--
--   1. PostGIS in schema extensions, plus `regions` (13 map regions; Tel Aviv's 3 cost
--      zones merged to one polygon/region) and `municipalities` (233 WGS84 MultiPolygons
--      with GiST index).
--   2. `properties.region_id` and `properties.municipality_id`, maintained by a BEFORE
--      INSERT OR UPDATE OF lat, lng trigger (ST_Covers, with ~2 km nearest-municipality
--      fallback for coastal/edge points). Also exposed on `properties_with_days_left`
--      and pinned in `properties_guard_publication()`.
--   3. Nullable `subscriber_preferences.region_id` (alert signup behavior unchanged for now;
--      check constraint widened so area_id OR address OR region_id satisfies it).
--
-- Idempotent and transactional (no BEGIN/COMMIT; the migrator wraps this file).

CREATE SCHEMA IF NOT EXISTS extensions;
GRANT USAGE ON SCHEMA extensions TO PUBLIC;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;

SET LOCAL search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- 1. Regions and municipalities
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS regions (
  id text PRIMARY KEY,
  name_he text NOT NULL UNIQUE,
  sort_order integer NOT NULL DEFAULT 0,
  label_lat double precision,
  label_lng double precision,
  bbox double precision[],
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT regions_id_format CHECK (id ~ '^[a-z0-9_]+$'),
  CONSTRAINT regions_name_he_not_blank CHECK (length(btrim(name_he)) > 0),
  CONSTRAINT regions_label_pair CHECK ((label_lat IS NULL) = (label_lng IS NULL)),
  CONSTRAINT regions_label_lat_range CHECK (
    label_lat IS NULL OR (label_lat >= -90 AND label_lat <= 90)
  ),
  CONSTRAINT regions_label_lng_range CHECK (
    label_lng IS NULL OR (label_lng >= -180 AND label_lng <= 180)
  ),
  CONSTRAINT regions_bbox_four CHECK (
    bbox IS NULL OR array_length(bbox, 1) = 4
  )
);

COMMENT ON TABLE regions IS
  'Display and alert regions (13 regions; Tel Aviv merged to one region for map geometry).';
COMMENT ON COLUMN regions.bbox IS
  'WGS84 bounding box [west, south, east, north] for map fitBounds.';

CREATE TABLE IF NOT EXISTS municipalities (
  id uuid PRIMARY KEY,
  name_he text NOT NULL UNIQUE,
  region_id text NOT NULL REFERENCES regions (id) ON DELETE RESTRICT,
  region_basis text NOT NULL,
  geom geometry(MultiPolygon, 4326) NOT NULL,
  label_lat double precision,
  label_lng double precision,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT municipalities_name_he_not_blank CHECK (length(btrim(name_he)) > 0),
  CONSTRAINT municipalities_region_basis_check CHECK (
    region_basis IN (
      'region_mapping',
      'estimated',
      'source_explicit',
      'split_below_municipal_level'
    )
  ),
  CONSTRAINT municipalities_label_pair CHECK ((label_lat IS NULL) = (label_lng IS NULL)),
  CONSTRAINT municipalities_label_lat_range CHECK (
    label_lat IS NULL OR (label_lat >= -90 AND label_lat <= 90)
  ),
  CONSTRAINT municipalities_label_lng_range CHECK (
    label_lng IS NULL OR (label_lng >= -180 AND label_lng <= 180)
  )
);

COMMENT ON TABLE municipalities IS
  'Israeli municipalities with WGS84 MultiPolygon boundaries and region mapping.';
COMMENT ON COLUMN municipalities.region_basis IS
  'How the municipality was assigned to a region in the source dataset (e.g. region_mapping, estimated).';

CREATE INDEX IF NOT EXISTS municipalities_geom_gist_idx
  ON municipalities USING gist (geom);
CREATE INDEX IF NOT EXISTS municipalities_region_id_idx
  ON municipalities (region_id);

-- Public read, service_role write. Revoke Supabase default grants first.
ALTER TABLE regions ENABLE ROW LEVEL SECURITY;
ALTER TABLE municipalities ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON regions FROM PUBLIC;
REVOKE ALL ON municipalities FROM PUBLIC;
DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON regions FROM %I', role_name);
      EXECUTE format('REVOKE ALL ON municipalities FROM %I', role_name);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON regions TO service_role;
    GRANT ALL ON municipalities TO service_role;
  END IF;

  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('GRANT SELECT ON regions TO %I', role_name);
      EXECUTE format('GRANT SELECT ON municipalities TO %I', role_name);
    END IF;
  END LOOP;
END $$;

DROP POLICY IF EXISTS regions_service_role_all ON regions;
CREATE POLICY regions_service_role_all
  ON regions FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS municipalities_service_role_all ON municipalities;
CREATE POLICY municipalities_service_role_all
  ON municipalities FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS regions_public_select ON regions;
CREATE POLICY regions_public_select
  ON regions FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS municipalities_public_select ON municipalities;
CREATE POLICY municipalities_public_select
  ON municipalities FOR SELECT TO anon, authenticated USING (true);

-- ---------------------------------------------------------------------------
-- 2. Properties columns, spatial assignment trigger, guard, and public view
-- ---------------------------------------------------------------------------

ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS region_id text REFERENCES regions (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS municipality_id uuid REFERENCES municipalities (id) ON DELETE RESTRICT;

COMMENT ON COLUMN properties.region_id IS
  'Region derived from lat/lng via municipalities (ST_Covers with 2 km fallback). Public.';
COMMENT ON COLUMN properties.municipality_id IS
  'Municipality derived from lat/lng via municipalities (ST_Covers with 2 km fallback). Public.';

CREATE INDEX IF NOT EXISTS properties_region_id_idx
  ON properties (region_id)
  WHERE region_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS properties_municipality_id_idx
  ON properties (municipality_id)
  WHERE municipality_id IS NOT NULL;

-- Sorts alphabetically BEFORE properties_guard_publication, so on a reviewed
-- listing the guard still sees OLD and reverts any service_role location edit.
CREATE OR REPLACE FUNCTION properties_assign_region()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_point geometry(Point, 4326);
  v_muni_id uuid;
  v_region_id text;
BEGIN
  IF NEW.lat IS NULL OR NEW.lng IS NULL THEN
    NEW.municipality_id := NULL;
    NEW.region_id := NULL;
    RETURN NEW;
  END IF;

  v_point := ST_SetSRID(ST_MakePoint(NEW.lng, NEW.lat), 4326);

  SELECT m.id, m.region_id
  INTO v_muni_id, v_region_id
  FROM municipalities m
  WHERE ST_Covers(m.geom, v_point)
  ORDER BY m.name_he, m.id
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT m.id, m.region_id
    INTO v_muni_id, v_region_id
    FROM municipalities m
    WHERE ST_DWithin(m.geom, v_point, 0.03)
      AND ST_DWithin(m.geom::geography, v_point::geography, 2000)
    ORDER BY ST_Distance(m.geom::geography, v_point::geography), m.name_he, m.id
    LIMIT 1;
  END IF;

  NEW.municipality_id := v_muni_id;
  NEW.region_id := v_region_id;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION properties_assign_region() IS
  'BEFORE INSERT OR UPDATE OF lat, lng trigger: assigns municipality_id and region_id from WGS84 point using ST_Covers with a 2 km nearest-municipality fallback.';

REVOKE ALL ON FUNCTION properties_assign_region() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS properties_assign_region ON properties;
CREATE TRIGGER properties_assign_region
  BEFORE INSERT OR UPDATE OF lat, lng ON properties
  FOR EACH ROW
  EXECUTE FUNCTION properties_assign_region();

-- Publication guard: 018's body plus region_id and municipality_id pinned on
-- reviewed listings.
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
    -- 016 pins lat, lng, geo_source, geo_precision, and geocoded_at.
    -- 018 pins parcel_source. 026 pins region_id and municipality_id.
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
    NEW.lat := OLD.lat;
    NEW.lng := OLD.lng;
    NEW.geo_source := OLD.geo_source;
    NEW.geo_precision := OLD.geo_precision;
    NEW.geocoded_at := OLD.geocoded_at;
    NEW.parcel_source := OLD.parcel_source;
    NEW.region_id := OLD.region_id;
    NEW.municipality_id := OLD.municipality_id;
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
  'BEFORE write guard. Application roles cannot transition status to active. service_role cannot mutate published columns on a reviewed listing, including lat, lng, geo_source, geo_precision, geocoded_at, parcel_source, region_id, and municipality_id, and cannot change status or archive flags on a legacy_unreviewed listing. Outreach columns stay writable on a reviewed listing and are not proposed. SECURITY INVOKER so current_user is the writer.';

REVOKE ALL ON FUNCTION properties_guard_publication() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION properties_guard_publication() TO service_role;

-- Public view: 016's column list plus region_id and municipality_id.
DROP VIEW IF EXISTS properties_with_days_left;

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
  p.lat,
  p.lng,
  p.region_id,
  p.municipality_id,
  FLOOR(EXTRACT(EPOCH FROM (p.expires_at - now())) / 86400)::integer AS days_left,
  CASE
    WHEN p.auction_at IS NULL THEN NULL
    ELSE FLOOR(EXTRACT(EPOCH FROM (p.auction_at - now())) / 86400)::integer
  END AS days_to_auction
FROM properties p;

COMMENT ON VIEW properties_with_days_left IS
  'Public listing columns plus lat/lng, region_id, municipality_id, days_left and days_to_auction. security_invoker so property row security applies. Omits reviewed_at, reviewed_by, legacy_unreviewed, geo_source, geo_precision, geocoded_at, parcel_source, and lawyer-outreach columns.';

REVOKE ALL ON properties_with_days_left FROM PUBLIC, anon, authenticated;
GRANT SELECT ON properties_with_days_left TO anon, authenticated, service_role;
GRANT SELECT (region_id, municipality_id) ON properties TO anon;

-- ---------------------------------------------------------------------------
-- 3. Alert preferences schema preparation (alert matching unchanged for now)
-- ---------------------------------------------------------------------------

ALTER TABLE subscriber_preferences
  ADD COLUMN IF NOT EXISTS region_id text REFERENCES regions (id) ON DELETE RESTRICT;

COMMENT ON COLUMN subscriber_preferences.region_id IS
  'Optional region target for future map-based alert signups. Alert matching still uses area_id and address until Phase 2.';

ALTER TABLE subscriber_preferences
  DROP CONSTRAINT IF EXISTS subscriber_preferences_has_target,
  ADD CONSTRAINT subscriber_preferences_has_target CHECK (
    area_id IS NOT NULL OR address IS NOT NULL OR region_id IS NOT NULL
  );

CREATE INDEX IF NOT EXISTS subscriber_preferences_region_id_idx
  ON subscriber_preferences (region_id)
  WHERE region_id IS NOT NULL;
