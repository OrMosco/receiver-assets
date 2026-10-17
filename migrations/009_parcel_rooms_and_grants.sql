-- Parcel identifiers and room count. Migrations 001-008 stay as applied.

ALTER TABLE properties
  ADD COLUMN gush integer,
  ADD COLUMN helka integer,
  ADD COLUMN sub_helka integer,
  ADD COLUMN rooms numeric(3, 1),
  ADD CONSTRAINT properties_gush_positive CHECK (gush IS NULL OR gush > 0),
  ADD CONSTRAINT properties_helka_positive CHECK (helka IS NULL OR helka > 0),
  ADD CONSTRAINT properties_sub_helka_positive CHECK (sub_helka IS NULL OR sub_helka > 0),
  ADD CONSTRAINT properties_rooms_range CHECK (rooms IS NULL OR (rooms > 0 AND rooms <= 50));

COMMENT ON COLUMN properties.gush IS
  'Israeli land-registry block number (גוש). Optional. A positive integer when set.';
COMMENT ON COLUMN properties.helka IS
  'Israeli land-registry parcel number (חלקה). Optional. A positive integer when set.';
COMMENT ON COLUMN properties.sub_helka IS
  'Israeli land-registry sub-parcel (תת-חלקה). Optional. A positive integer when set.';
COMMENT ON COLUMN properties.rooms IS
  'Room count, optional. Greater than 0 and at most 50, with one decimal place so halves such as 3.5 fit.';

CREATE INDEX properties_gush_helka_idx
  ON properties (gush, helka)
  WHERE gush IS NOT NULL AND helka IS NOT NULL;

-- Backfill rooms from a published name such as "3.5 חדרים".
-- Separate from the column change, and safe to run again: only null rooms are filled,
-- and only when the captured count already satisfies the rooms check.
UPDATE properties
SET rooms = captured.rooms
FROM (
  SELECT
    id,
    substring(name FROM '(\d+(\.\d)?) חדרים')::numeric AS rooms
  FROM properties
  WHERE rooms IS NULL
    AND name ~ '(\d+(\.\d)?) חדרים'
) AS captured
WHERE properties.id = captured.id
  AND captured.rooms > 0
  AND captured.rooms <= 50;

-- The view from 008 expanded p.* before these columns existed.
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
  'Properties plus days_left (whole days until expires_at, record expiry) and days_to_auction (whole days until auction_at, null when there is no auction). Both use now() and are negative after that instant. security_invoker so property row security applies. Includes lawyer_phone, gush, helka, sub_helka, and rooms. Photographs are never AI-generated.';

-- Recreating the view picks up Supabase default privileges, which grant anon and
-- authenticated INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, and TRIGGER.
-- Table policies are unchanged. anon and authenticated may only select this view.
REVOKE ALL ON properties_with_days_left FROM anon, authenticated;
GRANT SELECT ON properties_with_days_left TO anon, authenticated, service_role;

-- receivers_public was not recreated, but the same default privileges can leave
-- write grants behind. anon keeps SELECT only. authenticated is not re-granted.
REVOKE ALL ON receivers_public FROM anon, authenticated;
GRANT SELECT ON receivers_public TO anon;
