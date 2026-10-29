-- One WGS84 point per property. There is no parcel polygon column, on purpose.
--
-- Ordering: 010_admin_review.sql through 015_ad_sources.sql sort first.
-- This file was opened as 013 and renumbered to 016 so it runs after 014 and
-- 015. It does not read tables or buckets from 012 or 015.
-- 010 recreated properties_with_days_left and properties_guard_publication,
-- and 014 replaced the guard again to leave the outreach columns writable.
-- This file replaces both once more as a superset: the guard below is 014's
-- body (outreach columns writable and not proposed) plus pins for the new
-- location columns, and the view is 010's column list plus lat/lng (outreach
-- columns stay off it). Do not re-apply the 010 or 014 function body after
-- this file, or the location columns would no longer be pinned on a reviewed
-- listing.
--
-- lat/lng are public. geo_source, geo_precision, and geocoded_at are not.
-- A row with geocoded_at set, geo_source null, and lat/lng null is waiting for
-- a manual pin. geo_source manual is never overwritten by the geocoder.

ALTER TABLE properties
  ADD COLUMN lat double precision,
  ADD COLUMN lng double precision,
  ADD COLUMN geo_source text,
  ADD COLUMN geo_precision text,
  ADD COLUMN geocoded_at timestamptz,
  ADD CONSTRAINT properties_geo_coordinates_pair CHECK (
    (lat IS NULL AND lng IS NULL) OR (lat IS NOT NULL AND lng IS NOT NULL)
  ),
  ADD CONSTRAINT properties_lat_range CHECK (
    lat IS NULL OR (lat >= -90 AND lat <= 90)
  ),
  ADD CONSTRAINT properties_lng_range CHECK (
    lng IS NULL OR (lng >= -180 AND lng <= 180)
  ),
  ADD CONSTRAINT properties_geo_source_check CHECK (
    geo_source IN ('parcel', 'address', 'manual')
  ),
  ADD CONSTRAINT properties_geo_precision_check CHECK (
    geo_precision IN ('parcel', 'street', 'city')
  ),
  ADD CONSTRAINT properties_geo_source_has_point CHECK (
    geo_source IS NULL
    OR geo_source = 'manual'
    OR (lat IS NOT NULL AND lng IS NOT NULL)
  );

COMMENT ON COLUMN properties.lat IS
  'WGS84 latitude of the property. One point, not a parcel polygon. Null until geocoded or set by hand. Public.';
COMMENT ON COLUMN properties.lng IS
  'WGS84 longitude of the property. One point, not a parcel polygon. Null until geocoded or set by hand. Public.';
COMMENT ON COLUMN properties.geo_source IS
  'How lat/lng were chosen: parcel (Survey of Israel centroid), address (Mapbox, accepted only inside the city), or manual. Null when the point is unset. manual is never overwritten by the geocoder. Not on the public view, and anon has no SELECT.';
COMMENT ON COLUMN properties.geo_precision IS
  'parcel, street, or city. Null when the point is unset. Not on the public view, and anon has no SELECT.';
COMMENT ON COLUMN properties.geocoded_at IS
  'When the last geocode attempt finished. Null means not attempted. Set with lat/lng still null and geo_source null is the manual-review flag. Clear it to try again. Not on the public view, and anon has no SELECT.';

-- Bounding box on the point. The query expression has to match the index:
--   WHERE point(lng, lat) <@ box(point(west, south), point(east, north))
-- west/south/east/north are WGS84. This index does not store a polygon.
CREATE INDEX properties_geo_bbox_idx
  ON properties USING gist (point(lng, lat))
  WHERE lat IS NOT NULL AND lng IS NOT NULL;

COMMENT ON INDEX properties_geo_bbox_idx IS
  'GiST index for a WGS84 bounding box around the property point. Not a parcel polygon.';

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
    -- 016 pins lat, lng, geo_source, geo_precision, and geocoded_at.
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
  'BEFORE write guard. Application roles cannot transition status to active. service_role cannot mutate published columns on a reviewed listing, including lat, lng, geo_source, geo_precision, and geocoded_at, and cannot change status or archive flags on a legacy_unreviewed listing. Outreach columns stay writable on a reviewed listing and are not proposed. SECURITY INVOKER so current_user is the writer.';

REVOKE ALL ON FUNCTION properties_guard_publication() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION properties_guard_publication() TO service_role;

-- 010 lists columns explicitly and omits the review fields. Add lat/lng only.
-- geo_source, geo_precision, geocoded_at, and 014's outreach columns stay off
-- this view.
-- CREATE OR REPLACE cannot insert columns ahead of days_left, so drop and recreate.
DROP VIEW properties_with_days_left;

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
  FLOOR(EXTRACT(EPOCH FROM (p.expires_at - now())) / 86400)::integer AS days_left,
  CASE
    WHEN p.auction_at IS NULL THEN NULL
    ELSE FLOOR(EXTRACT(EPOCH FROM (p.auction_at - now())) / 86400)::integer
  END AS days_to_auction
FROM properties p;

COMMENT ON VIEW properties_with_days_left IS
  'Public listing columns plus lat/lng (one WGS84 point, not a parcel polygon), days_left (whole days until expires_at) and days_to_auction (whole days until auction_at, null when there is no auction). Both clocks use now() and are negative after that instant. security_invoker so property row security applies. Omits reviewed_at, reviewed_by, legacy_unreviewed, geo_source, geo_precision, geocoded_at, and the lawyer-outreach columns. Photographs are never AI-generated.';

-- Recreating the view picks up Supabase default privileges, which grant anon and
-- authenticated INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER.
-- anon and authenticated may only select this view.
REVOKE ALL ON properties_with_days_left FROM PUBLIC, anon, authenticated;
GRANT SELECT ON properties_with_days_left TO anon, authenticated, service_role;

-- 010 replaced anon's table SELECT with an explicit column list. New columns
-- are not included. Publish the point only. The bookkeeping columns stay revoked.
GRANT SELECT (lat, lng) ON properties TO anon;
