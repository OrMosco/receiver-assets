-- Free geocoding. Apply after 017_property_photos.sql (filename order).
--
-- Decision of 05/11/2026: the paid Mapbox Permanent Geocoding is removed.
-- Mapbox stays on the website for map tiles only. npm run geocode uses free
-- sources, in this order:
--   1. The listing's block and parcel (גוש / חלקה): the Survey of Israel parcel
--      centroid (open.govmap.gov.il WFS).
--   2. Only an address: OpenStreetMap Nominatim finds the house inside the
--      listing's city, then the Survey of Israel finds the parcel under it. That
--      parcel's centroid is the point, and an empty gush/helka is filled from it
--      with parcel_source = 'address'. No approval step, by Or's decision.
--   3. Nothing found: no point. Nothing is written, and the next run tries again
--      from the cache. There is no manual-pin queue for these rows.
-- When documents later bring the listing's own gush/helka, parcel_source goes
-- back to null and the next run moves the point to that parcel.
--
-- What this file does:
--   1. geocode_cache: every provider answer, found or not found, so a parcel,
--      an address, or a point is requested once. Errors are not stored.
--   2. properties.parcel_source and a trigger that clears it when someone else
--      changes gush or helka.
--   3. properties_guard_publication: 016's body plus parcel_source pinned on a
--      reviewed listing. Do not re-apply the 016 body after this file.
--
-- Not touched: the 016 location columns and constraints, and
-- properties_with_days_left (parcel_source is not on it, and anon has no
-- column grant for it). gush and helka stay public as before.

-- ---------------------------------------------------------------------------
-- 1. geocode_cache
-- ---------------------------------------------------------------------------

CREATE TABLE geocode_cache (
  provider text NOT NULL,
  lookup_key text NOT NULL,
  found boolean NOT NULL,
  lat double precision,
  lng double precision,
  details jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, lookup_key),
  CONSTRAINT geocode_cache_provider_check CHECK (provider IN ('govmap', 'nominatim', 'govmap_point')),
  CONSTRAINT geocode_cache_key_length CHECK (char_length(lookup_key) BETWEEN 1 AND 1000),
  CONSTRAINT geocode_cache_answer_shape CHECK (
    (found AND lat IS NOT NULL AND lng IS NOT NULL)
    OR (NOT found AND lat IS NULL AND lng IS NULL AND details IS NULL)
  ),
  CONSTRAINT geocode_cache_lat_range CHECK (lat IS NULL OR (lat >= -90 AND lat <= 90)),
  CONSTRAINT geocode_cache_lng_range CHECK (lng IS NULL OR (lng >= -180 AND lng <= 180)),
  CONSTRAINT geocode_cache_details_object CHECK (details IS NULL OR jsonb_typeof(details) = 'object')
);

COMMENT ON TABLE geocode_cache IS
  'One row per free-provider lookup, found or not found. govmap: "<gush>/<helka>" to a parcel centroid. nominatim: normalized "address|city" to a point (details: rank, localities). govmap_point: rounded ITM "x,y" to the parcel under it (details: gush, helka). Errors are not cached. Delete a row to ask again. Internal: anon and authenticated have no access.';

ALTER TABLE geocode_cache ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON geocode_cache FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON geocode_cache TO service_role;

CREATE POLICY geocode_cache_service_all
  ON geocode_cache
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ---------------------------------------------------------------------------
-- 2. parcel_source
-- ---------------------------------------------------------------------------

ALTER TABLE properties
  ADD COLUMN parcel_source text,
  ADD CONSTRAINT properties_parcel_source_check CHECK (parcel_source IN ('address')),
  ADD CONSTRAINT properties_parcel_source_has_parcel CHECK (
    parcel_source IS NULL OR (gush IS NOT NULL AND helka IS NOT NULL)
  );

COMMENT ON COLUMN properties.parcel_source IS
  'Where gush/helka came from. Null: the listing or its documents. address: the geocoder found the parcel under the address point. Cleared automatically when anyone else changes gush or helka. Not on the public view, and anon has no SELECT.';

COMMENT ON COLUMN properties.geo_source IS
  'How lat/lng were chosen: parcel (Survey of Israel centroid of the listing''s own gush/helka), address (since 018: the centroid of the parcel under the OpenStreetMap address point, or that point; before 018: Mapbox), or manual. Null when the point is unset. manual is never overwritten by the geocoder. Not on the public view, and anon has no SELECT.';

CREATE OR REPLACE FUNCTION properties_reset_parcel_source()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  -- The geocoder sets parcel_source together with gush/helka. Any other change
  -- to gush or helka means the listing's own parcel arrived.
  IF OLD.parcel_source IS NOT NULL
     AND NEW.parcel_source IS NOT DISTINCT FROM OLD.parcel_source
     AND (NEW.gush IS DISTINCT FROM OLD.gush OR NEW.helka IS DISTINCT FROM OLD.helka)
  THEN
    NEW.parcel_source := NULL;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION properties_reset_parcel_source() IS
  'BEFORE UPDATE OF gush, helka. Clears parcel_source when gush or helka change without the writer setting parcel_source, so the next geocode run moves an address point to the listing''s own parcel.';

REVOKE ALL ON FUNCTION properties_reset_parcel_source() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION properties_reset_parcel_source() TO service_role;

CREATE TRIGGER properties_reset_parcel_source
  BEFORE UPDATE OF gush, helka ON properties
  FOR EACH ROW
  EXECUTE FUNCTION properties_reset_parcel_source();

-- ---------------------------------------------------------------------------
-- 3. Publication guard: 016's body plus parcel_source
-- ---------------------------------------------------------------------------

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
  -- Writable by service_role on a reviewed listing. Not publication fields.
  -- Excluded from the proposal diff and not copied back from OLD.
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
    -- A new stored column on properties must be added here; otherwise a
    -- service_role upsert can publish it onto a reviewed listing.
    -- 016 pins lat, lng, geo_source, geo_precision, and geocoded_at. 018 pins parcel_source.
    -- Outreach columns are the exception: they are internal and stay as NEW.
    -- A reviewed listing keeps its published updated_at when only those change.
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

  -- Legacy rows stay published until Or decides. Content edits still apply.
  -- Status and archive flags do not, including a reset to 'new'.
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

    -- A status-only attempt should not look like an edit. properties_before_write
    -- already bumped updated_at; put the bookkeeping back when content is unchanged
    -- so the audit trigger sees a no-op. expires_at is generated and is not assigned.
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
  'BEFORE write guard. Application roles cannot transition status to active. service_role cannot mutate published columns on a reviewed listing, including lat, lng, geo_source, geo_precision, geocoded_at, and parcel_source, and cannot change status or archive flags on a legacy_unreviewed listing. Outreach columns stay writable on a reviewed listing and are not proposed. SECURITY INVOKER so current_user is the writer.';

REVOKE ALL ON FUNCTION properties_guard_publication() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION properties_guard_publication() TO service_role;
