-- Photographs for a listing. AI-generated images are not allowed.
-- image_source has no generated/AI value and must not gain one.

CREATE TYPE image_source AS ENUM (
  'street_view',
  'aerial',
  'area_photo',
  'uploaded'
);

ALTER TABLE properties
  ADD COLUMN image_url text,
  ADD COLUMN image_source image_source,
  ADD COLUMN image_is_illustrative boolean NOT NULL DEFAULT false,
  ADD COLUMN image_captured_at date;

COMMENT ON COLUMN properties.image_url IS
  'URL of a real photograph: the property, or the surrounding area when image_is_illustrative is true. AI-generated images are not allowed.';
COMMENT ON COLUMN properties.image_source IS
  'Origin of the photograph: street_view, aerial, area_photo, or uploaded. AI-generated images are not allowed and this enum must not gain a generated or AI value.';
COMMENT ON COLUMN properties.image_is_illustrative IS
  'True when the photograph shows the area rather than the property itself. The UI must label those images as illustrative.';
COMMENT ON COLUMN properties.image_captured_at IS
  'Calendar date the photograph was captured, such as a Street View capture date.';

-- The previous view expanded p.* before these columns existed.
-- CREATE OR REPLACE cannot insert columns ahead of days_left, so drop and recreate.
DROP VIEW properties_with_days_left;

CREATE VIEW properties_with_days_left
WITH (security_invoker = true) AS
SELECT
  p.*,
  FLOOR(EXTRACT(EPOCH FROM (p.expires_at - now())) / 86400)::integer AS days_left,
  CASE
    WHEN p.auction_at IS NULL THEN NULL
    ELSE FLOOR(EXTRACT(EPOCH FROM (p.auction_at - now())) / 86400)::integer
  END AS days_to_auction
FROM properties p;

COMMENT ON VIEW properties_with_days_left IS
  'Properties plus days_left (whole days until expires_at, record expiry) and days_to_auction (whole days until auction_at, null when there is no auction). Both use now() and are negative after that instant. security_invoker so property row security applies. Photographs are never AI-generated.';

GRANT SELECT ON properties_with_days_left TO anon, service_role;

-- Public-read bucket. Skipped when Storage is absent or the migration role cannot write it,
-- so the column changes above still commit. Writes stay with service_role: anon has no
-- insert, update, or delete policy. Hosted service_role also bypasses row security.
DO $bucket$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'storage schema is not available; property-images bucket was not created';
    RETURN;
  END IF;

  INSERT INTO storage.buckets (id, name, public)
  VALUES ('property-images', 'property-images', true)
  ON CONFLICT (id) DO UPDATE
    SET public = true,
        name = EXCLUDED.name;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'property_images_public_read'
  ) THEN
    CREATE POLICY property_images_public_read
      ON storage.objects
      FOR SELECT
      TO anon, authenticated
      USING (bucket_id = 'property-images');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'property_images_service_write'
  ) THEN
    CREATE POLICY property_images_service_write
      ON storage.objects
      FOR ALL
      TO service_role
      USING (bucket_id = 'property-images')
      WITH CHECK (bucket_id = 'property-images');
  END IF;
EXCEPTION
  WHEN insufficient_privilege OR undefined_column OR undefined_table OR not_null_violation THEN
    RAISE NOTICE 'property-images bucket was not created (%). Create a public bucket of that name in the Supabase dashboard and allow anon select only.', SQLERRM;
END
$bucket$;
