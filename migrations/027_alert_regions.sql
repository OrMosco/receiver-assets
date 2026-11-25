-- Region and municipality targets for alert signup (docs/regions.md, docs/alerts-plan.md).
--
-- 026 added nullable subscriber_preferences.region_id and widened the target
-- check, but left subscribe_to_alerts and preference_matches_property on the
-- city/address model. This migration:
--
--   1. Adds nullable subscriber_preferences.municipality_id and widens
--      subscriber_preferences_has_target once more (area, address, region, or
--      municipality).
--   2. Replaces subscribe_to_alerts with the same leading arguments plus
--      optional p_region_ids text[] and p_municipality_ids uuid[] (defaults
--      '{}'). The previous 022 signature is dropped so PostgREST sees one
--      function. Existing named and positional callers that omit the new
--      arguments keep working. p_area_ids also defaults to '{}' so a
--      region-only signup may omit it.
--   3. Updates preference_matches_property so a region_id / municipality_id
--      on the preference matches the same columns on the property. Unset
--      columns stay ignored, as with area_id and address.
--
-- Semantics of the new arguments (one preference row per target, cap 30):
--   - A region with no selected municipality becomes a whole-region row
--     (region_id set, municipality_id null): it matches every property in
--     that region.
--   - A municipality narrows its region: one row with both municipality_id
--     and that municipality's region_id. It does not also insert a
--     whole-region row for the same region. A municipality may be sent
--     without its region in p_region_ids; the region is implied from
--     municipalities.region_id.
--   - area_id rows are unchanged, and may be combined with region/municipality
--     rows in the same signup.
--
-- Idempotent and transactional (no BEGIN/COMMIT; the migrator wraps this file).

-- ---------------------------------------------------------------------------
-- 1. Preference target: municipality
-- ---------------------------------------------------------------------------

ALTER TABLE subscriber_preferences
  ADD COLUMN IF NOT EXISTS municipality_id uuid REFERENCES municipalities (id) ON DELETE RESTRICT;

COMMENT ON COLUMN subscriber_preferences.municipality_id IS
  'Optional municipality target for map-based alert signups. When set, the row also stores that municipality''s region_id. Matches properties.municipality_id.';

COMMENT ON COLUMN subscriber_preferences.region_id IS
  'Optional region target for map-based alert signups. Alone it matches every property in the region; together with municipality_id it names the municipality''s region.';

ALTER TABLE subscriber_preferences
  DROP CONSTRAINT IF EXISTS subscriber_preferences_has_target,
  ADD CONSTRAINT subscriber_preferences_has_target CHECK (
    area_id IS NOT NULL
    OR address IS NOT NULL
    OR region_id IS NOT NULL
    OR municipality_id IS NOT NULL
  );

CREATE INDEX IF NOT EXISTS subscriber_preferences_municipality_id_idx
  ON subscriber_preferences (municipality_id)
  WHERE municipality_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. Matching: include region_id and municipality_id
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION preference_matches_property(
  pref subscriber_preferences,
  prop properties
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    (
      pref.area_id IS NULL
      OR pref.area_id = prop.area_id
      OR EXISTS (
        SELECT 1
        FROM areas pref_area
        LEFT JOIN areas prop_area ON prop_area.id = prop.area_id
        WHERE pref_area.id = pref.area_id
          AND pref_area.neighborhood IS NULL
          AND lower(btrim(pref_area.city)) = lower(btrim(COALESCE(prop_area.city, prop.city)))
      )
    )
    AND (
      pref.address IS NULL
      OR normalize_address(pref.address) = prop.normalized_address
    )
    AND (pref.region_id IS NULL OR pref.region_id = prop.region_id)
    AND (pref.municipality_id IS NULL OR pref.municipality_id = prop.municipality_id)
    AND (pref.property_type IS NULL OR pref.property_type = prop.property_type)
    AND (pref.min_price IS NULL OR prop.min_price IS NULL OR prop.min_price >= pref.min_price)
    AND (pref.max_price IS NULL OR prop.min_price IS NULL OR prop.min_price <= pref.max_price);
$$;

COMMENT ON FUNCTION preference_matches_property(subscriber_preferences, properties) IS
  'True when this preference should notify the subscriber about the property. area_id, address, region_id, and municipality_id that are set must all match; null columns are ignored.';

-- ---------------------------------------------------------------------------
-- 3. Signup RPC: optional region and municipality arrays
-- ---------------------------------------------------------------------------

-- Drop both the 022 signature and this file's signature so a second run, or a
-- partial run, does not leave two overloads for PostgREST.
DROP FUNCTION IF EXISTS subscribe_to_alerts(
  text, uuid[], text, text, property_type, numeric, numeric, alert_frequency
);
DROP FUNCTION IF EXISTS subscribe_to_alerts(
  text, uuid[], text, text, property_type, numeric, numeric, alert_frequency, text[], uuid[]
);

CREATE FUNCTION subscribe_to_alerts(
  p_email text,
  p_area_ids uuid[] DEFAULT '{}',
  p_consent_version text DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_property_type property_type DEFAULT NULL,
  p_min_price numeric DEFAULT NULL,
  p_max_price numeric DEFAULT NULL,
  p_frequency alert_frequency DEFAULT 'immediate',
  p_region_ids text[] DEFAULT '{}',
  p_municipality_ids uuid[] DEFAULT '{}'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_name text := NULLIF(btrim(COALESCE(p_name, '')), '');
  v_consent text := NULLIF(btrim(COALESCE(p_consent_version, '')), '');
  v_frequency alert_frequency := COALESCE(p_frequency, 'immediate');
  v_areas uuid[];
  v_regions text[];
  v_munis uuid[];
  v_whole_regions text[];
  v_known integer;
  v_targets integer;
  v_existing subscribers%ROWTYPE;
  v_subscriber_id uuid;
BEGIN
  IF length(v_email) > 320 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'invalid email' USING ERRCODE = '22023';
  END IF;
  IF v_consent IS NULL OR length(v_consent) > 100 THEN
    RAISE EXCEPTION 'consent is required' USING ERRCODE = '22023';
  END IF;
  IF v_name IS NOT NULL AND length(v_name) > 200 THEN
    RAISE EXCEPTION 'name is too long' USING ERRCODE = '22023';
  END IF;
  IF p_min_price < 0 OR p_max_price < 0 OR p_min_price > p_max_price THEN
    RAISE EXCEPTION 'invalid price range' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT area_id), '{}')
  INTO v_areas
  FROM unnest(COALESCE(p_area_ids, '{}'::uuid[])) AS area_id
  WHERE area_id IS NOT NULL;

  SELECT COALESCE(array_agg(DISTINCT btrim(region_id)), '{}')
  INTO v_regions
  FROM unnest(COALESCE(p_region_ids, '{}'::text[])) AS region_id
  WHERE NULLIF(btrim(region_id), '') IS NOT NULL;

  SELECT COALESCE(array_agg(DISTINCT muni_id), '{}')
  INTO v_munis
  FROM unnest(COALESCE(p_municipality_ids, '{}'::uuid[])) AS muni_id
  WHERE muni_id IS NOT NULL;

  SELECT count(*) INTO v_known FROM areas WHERE id = ANY (v_areas);
  IF v_known <> cardinality(v_areas) THEN
    RAISE EXCEPTION 'unknown area' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO v_known FROM regions WHERE id = ANY (v_regions);
  IF v_known <> cardinality(v_regions) THEN
    RAISE EXCEPTION 'unknown region' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO v_known FROM municipalities WHERE id = ANY (v_munis);
  IF v_known <> cardinality(v_munis) THEN
    RAISE EXCEPTION 'unknown municipality' USING ERRCODE = '22023';
  END IF;

  -- Alias the unnest so `region_id` is not taken as municipalities.region_id
  -- (which would make NOT EXISTS true for every selected municipality).
  SELECT COALESCE(array_agg(selected.region_id), '{}')
  INTO v_whole_regions
  FROM unnest(v_regions) AS selected(region_id)
  WHERE NOT EXISTS (
    SELECT 1
    FROM municipalities m
    WHERE m.id = ANY (v_munis)
      AND m.region_id = selected.region_id
  );

  v_targets := cardinality(v_areas) + cardinality(v_munis) + cardinality(v_whole_regions);
  IF v_targets = 0 OR v_targets > 30 THEN
    RAISE EXCEPTION 'choose between 1 and 30 areas or regions' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM subscribers
  WHERE lower(email) = v_email
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.email_confirmed_at IS NOT NULL
      AND v_existing.subscription_status = 'active'
    THEN
      RETURN;
    END IF;
    v_subscriber_id := v_existing.id;
    UPDATE subscribers
    SET
      name = COALESCE(v_name, name),
      subscription_status = 'active',
      email_confirmed_at = NULL,
      unsubscribed_at = NULL,
      consent_version = v_consent,
      consented_at = now(),
      alert_frequency = v_frequency
    WHERE id = v_subscriber_id;
    DELETE FROM subscriber_preferences WHERE subscriber_id = v_subscriber_id;
  ELSE
    BEGIN
      INSERT INTO subscribers (name, email, preferred_channel, consent_version, consented_at, alert_frequency)
      VALUES (v_name, v_email, 'email', v_consent, now(), v_frequency)
      RETURNING id INTO v_subscriber_id;
    EXCEPTION WHEN unique_violation THEN
      RETURN;
    END;
  END IF;

  INSERT INTO subscriber_preferences (subscriber_id, area_id, property_type, min_price, max_price)
  SELECT v_subscriber_id, area_id, p_property_type, p_min_price, p_max_price
  FROM unnest(v_areas) AS area_id;

  INSERT INTO subscriber_preferences (
    subscriber_id, region_id, municipality_id, property_type, min_price, max_price
  )
  SELECT v_subscriber_id, m.region_id, m.id, p_property_type, p_min_price, p_max_price
  FROM municipalities m
  WHERE m.id = ANY (v_munis);

  INSERT INTO subscriber_preferences (subscriber_id, region_id, property_type, min_price, max_price)
  SELECT v_subscriber_id, region_id, p_property_type, p_min_price, p_max_price
  FROM unnest(v_whole_regions) AS region_id;
END;
$$;

COMMENT ON FUNCTION subscribe_to_alerts(
  text, uuid[], text, text, property_type, numeric, numeric, alert_frequency, text[], uuid[]
) IS
  'Alert signup for the website (anon). Optional p_region_ids and p_municipality_ids (026/027). A region with no municipalities is the whole region; a municipality narrows its region (implied if omitted from p_region_ids). Combined cap of 30 targets. Same answer for a new and a known address. SQLSTATE 22023 for invalid input.';

REVOKE ALL ON FUNCTION subscribe_to_alerts(
  text, uuid[], text, text, property_type, numeric, numeric, alert_frequency, text[], uuid[]
) FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION subscribe_to_alerts(text, uuid[], text, text, property_type, numeric, numeric, alert_frequency, text[], uuid[]) TO %I',
        role_name
      );
    END IF;
  END LOOP;
END $$;
