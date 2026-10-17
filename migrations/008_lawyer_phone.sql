-- A listing may publish a lawyer phone instead of an email.
-- At least one of lawyer_email and lawyer_phone is required.
-- Dedup stays address + auction date, and alerts do not match on the phone,
-- so the number is stored as published (trimmed) rather than as a digits-only key.

ALTER TABLE properties
  ADD COLUMN lawyer_phone text,
  ALTER COLUMN lawyer_email DROP NOT NULL,
  DROP CONSTRAINT properties_lawyer_email_format,
  ADD CONSTRAINT properties_lawyer_email_format CHECK (
    lawyer_email IS NULL
    OR lawyer_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  ADD CONSTRAINT properties_lawyer_phone_format CHECK (
    lawyer_phone IS NULL
    OR (
      char_length(lawyer_phone) BETWEEN 7 AND 24
      AND lawyer_phone ~ '^\+?[0-9[:space:]()\-]*[0-9][0-9[:space:]()\-]*$'
      AND length(regexp_replace(lawyer_phone, '[^0-9]', '', 'g')) BETWEEN 7 AND 15
    )
  ),
  ADD CONSTRAINT properties_lawyer_contact_present CHECK (
    (lawyer_email IS NOT NULL AND length(btrim(lawyer_email)) > 0)
    OR (lawyer_phone IS NOT NULL AND length(btrim(lawyer_phone)) > 0)
  );

COMMENT ON COLUMN properties.lawyer_email IS
  'Email of the lawyer handling the sale. Optional when lawyer_phone is set. At least one of lawyer_email and lawyer_phone is required.';
COMMENT ON COLUMN properties.lawyer_phone IS
  'Phone of the lawyer handling the sale, as published. Optional when lawyer_email is set. Digits, with an optional leading +, spaces, hyphens, and parentheses (7–15 digits, at most 24 characters). Trimmed on write. Not a dedup or alert key. At least one of lawyer_email and lawyer_phone is required.';

CREATE INDEX properties_lawyer_phone_idx
  ON properties (lawyer_phone)
  WHERE lawyer_phone IS NOT NULL;

-- Blank contact fields are stored as null so the presence check sees a real value.
CREATE OR REPLACE FUNCTION properties_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.lawyer_email := NULLIF(btrim(NEW.lawyer_email), '');
  NEW.lawyer_phone := NULLIF(btrim(NEW.lawyer_phone), '');

  NEW.normalized_address := normalize_address(COALESCE(NEW.normalized_address, NEW.address));
  IF NEW.normalized_address IS NULL THEN
    RAISE EXCEPTION 'address is blank after normalization'
      USING ERRCODE = '23514';
  END IF;

  NEW.dedup_key := NEW.normalized_address || '|' || COALESCE(
    to_char((NEW.auction_at AT TIME ZONE 'Asia/Jerusalem')::date, 'YYYY-MM-DD'),
    ''
  );

  IF NEW.is_archived AND NEW.archived_at IS NULL THEN
    NEW.archived_at := clock_timestamp();
  ELSIF NOT NEW.is_archived THEN
    NEW.archived_at := NULL;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := clock_timestamp();
  END IF;

  RETURN NEW;
END;
$$;

-- The view from 007 expanded p.* before lawyer_phone existed.
-- CREATE OR REPLACE cannot insert a column ahead of days_left, so drop and recreate.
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
  'Properties plus days_left (whole days until expires_at, record expiry) and days_to_auction (whole days until auction_at, null when there is no auction). Both use now() and are negative after that instant. security_invoker so property row security applies. Includes lawyer_phone. Photographs are never AI-generated.';

GRANT SELECT ON properties_with_days_left TO anon, service_role;

-- GRANT SELECT ON properties TO anon (migration 006) is table-wide, so lawyer_phone
-- is readable by anon the same way lawyer_email is. receivers_public still hides
-- the receiver directory phone; the public contact is the listing's own phone or email.
