-- Receiver-sale listings. Rows are archived, never deleted.

CREATE TABLE properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lawyer_email text NOT NULL,
  law_firm text NOT NULL,
  address text NOT NULL,
  city text NOT NULL,
  property_type property_type NOT NULL,
  name text,
  normalized_address text NOT NULL,
  area_id uuid REFERENCES areas (id) ON DELETE RESTRICT,
  size_sqm numeric(10, 2),
  min_price numeric(14, 2),
  auction_at timestamptz,
  market_comparison text,
  avg_price_per_sqm numeric(14, 2),
  recommended_bid numeric(14, 2),
  receiver_id uuid REFERENCES receivers (id) ON DELETE RESTRICT,
  document_url text,
  status property_status NOT NULL DEFAULT 'new',
  scanned_at timestamptz NOT NULL DEFAULT now(),
  -- 30 days measured in UTC, so a client timezone or a DST change cannot move the deadline.
  expires_at timestamptz GENERATED ALWAYS AS (
    ((scanned_at AT TIME ZONE 'UTC') + interval '30 days') AT TIME ZONE 'UTC'
  ) STORED,
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  dedup_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT properties_lawyer_email_format CHECK (
    lawyer_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  CONSTRAINT properties_law_firm_not_blank CHECK (length(btrim(law_firm)) > 0),
  CONSTRAINT properties_address_not_blank CHECK (length(btrim(address)) > 0),
  CONSTRAINT properties_city_not_blank CHECK (length(btrim(city)) > 0),
  CONSTRAINT properties_size_positive CHECK (size_sqm IS NULL OR size_sqm > 0),
  CONSTRAINT properties_min_price_nonnegative CHECK (min_price IS NULL OR min_price >= 0),
  CONSTRAINT properties_avg_price_nonnegative CHECK (
    avg_price_per_sqm IS NULL OR avg_price_per_sqm >= 0
  ),
  CONSTRAINT properties_recommended_bid_nonnegative CHECK (
    recommended_bid IS NULL OR recommended_bid >= 0
  ),
  CONSTRAINT properties_archive_pair CHECK (
    (is_archived AND archived_at IS NOT NULL)
    OR (NOT is_archived AND archived_at IS NULL)
  ),
  CONSTRAINT properties_dedup_key_unique UNIQUE (dedup_key)
);

COMMENT ON TABLE properties IS
  'Receiver-sale listings (כונס נכסים). Rows are archived, never deleted. Publication source and ad images are intentionally not stored.';
COMMENT ON COLUMN properties.lawyer_email IS
  'Email of the lawyer handling the sale. Required on every listing.';
COMMENT ON COLUMN properties.normalized_address IS
  'Maintained by trigger from this column when supplied, otherwise from address.';
COMMENT ON COLUMN properties.dedup_key IS
  'Unique key maintained by trigger: normalized address + auction calendar date in Asia/Jerusalem. Undated listings use an empty date.';
COMMENT ON COLUMN properties.scanned_at IS
  'When the listing was collected. expires_at is scanned_at plus 30 days.';
COMMENT ON COLUMN properties.expires_at IS
  'Generated: scanned_at plus 30 days, added in UTC. The daily archive job archives rows once this instant has passed.';
COMMENT ON COLUMN properties.document_url IS
  'Link to the lawyer''s sale document. Not an advertisement image.';

CREATE INDEX properties_auction_at_idx ON properties (auction_at);
CREATE INDEX properties_status_idx ON properties (status);
CREATE INDEX properties_area_id_idx ON properties (area_id);
CREATE INDEX properties_lawyer_email_idx ON properties (lawyer_email);
CREATE INDEX properties_receiver_id_idx ON properties (receiver_id);
CREATE INDEX properties_unarchived_expires_at_idx
  ON properties (expires_at)
  WHERE NOT is_archived;

CREATE OR REPLACE FUNCTION properties_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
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

CREATE TRIGGER properties_before_write
  BEFORE INSERT OR UPDATE ON properties
  FOR EACH ROW
  EXECUTE FUNCTION properties_before_write();

CREATE OR REPLACE FUNCTION prevent_property_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Deleting properties is not allowed. Set is_archived = true instead.'
    USING ERRCODE = '23001';
END;
$$;

CREATE TRIGGER properties_prevent_delete
  BEFORE DELETE ON properties
  FOR EACH ROW
  EXECUTE FUNCTION prevent_property_delete();

-- Owners ignore GRANT, but the trigger above still rejects DELETE.
REVOKE DELETE ON TABLE properties FROM PUBLIC;

-- days_left depends on now(), so it lives on a view rather than a stored column.
CREATE VIEW properties_with_days_left AS
SELECT
  p.*,
  FLOOR(EXTRACT(EPOCH FROM (p.expires_at - now())) / 86400)::integer AS days_left
FROM properties p;

COMMENT ON VIEW properties_with_days_left IS
  'Every property column plus days_left: whole days from now() until expires_at. Negative after expiry.';
