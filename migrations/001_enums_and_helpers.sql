-- Shared enums and helpers. Applied by `npm run migrate`; do not edit after apply.

CREATE TYPE property_type AS ENUM (
  'apartment',
  'house',
  'plot',
  'commercial',
  'other'
);

CREATE TYPE property_status AS ENUM (
  'new',
  'pending_approval',
  'active',
  'closed',
  'not_relevant'
);

CREATE TYPE contact_channel AS ENUM (
  'email',
  'sms',
  'whatsapp'
);

CREATE TYPE subscription_status AS ENUM (
  'active',
  'paused',
  'cancelled'
);

CREATE TYPE alert_status AS ENUM (
  'pending',
  'sent',
  'failed'
);

-- Case-fold, drop commas and periods, and collapse whitespace.
-- Used for dedup_key and for matching address preferences.
CREATE OR REPLACE FUNCTION normalize_address(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT NULLIF(
    btrim(
      regexp_replace(
        regexp_replace(lower(btrim(coalesce(raw, ''))), '[.,]', '', 'g'),
        '[[:space:]]+',
        ' ',
        'g'
      )
    ),
    ''
  );
$$;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
