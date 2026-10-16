-- Buyers who want alerts, and the areas or addresses they follow.

CREATE TABLE subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  phone text,
  preferred_channel contact_channel NOT NULL DEFAULT 'email',
  signed_up_at timestamptz NOT NULL DEFAULT now(),
  subscription_status subscription_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscribers_name_not_blank CHECK (length(btrim(name)) > 0),
  CONSTRAINT subscribers_email_format CHECK (
    email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  CONSTRAINT subscribers_email_unique UNIQUE (email)
);

COMMENT ON TABLE subscribers IS
  'Interested buyers. preferred_channel is copied onto each alert when it is created.';
COMMENT ON COLUMN subscribers.signed_up_at IS
  'When the buyer subscribed.';

CREATE TRIGGER subscribers_set_updated_at
  BEFORE UPDATE ON subscribers
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE subscriber_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscriber_id uuid NOT NULL REFERENCES subscribers (id) ON DELETE CASCADE,
  area_id uuid REFERENCES areas (id) ON DELETE RESTRICT,
  address text,
  property_type property_type,
  min_price numeric(14, 2),
  max_price numeric(14, 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscriber_preferences_has_target CHECK (
    area_id IS NOT NULL OR address IS NOT NULL
  ),
  CONSTRAINT subscriber_preferences_address_not_blank CHECK (
    address IS NULL OR length(btrim(address)) > 0
  ),
  CONSTRAINT subscriber_preferences_price_range CHECK (
    min_price IS NULL OR max_price IS NULL OR min_price <= max_price
  ),
  CONSTRAINT subscriber_preferences_min_price_nonnegative CHECK (
    min_price IS NULL OR min_price >= 0
  ),
  CONSTRAINT subscriber_preferences_max_price_nonnegative CHECK (
    max_price IS NULL OR max_price >= 0
  )
);

COMMENT ON TABLE subscriber_preferences IS
  'One area and/or address per row. property_type and the price range are optional filters.';
COMMENT ON COLUMN subscriber_preferences.area_id IS
  'City-wide areas (neighborhood NULL) also match properties in neighborhoods of that city.';
COMMENT ON COLUMN subscriber_preferences.address IS
  'Matched with normalize_address against the property. When both area and address are set, both must match.';

CREATE INDEX subscriber_preferences_subscriber_id_idx
  ON subscriber_preferences (subscriber_id);
CREATE INDEX subscriber_preferences_area_id_idx
  ON subscriber_preferences (area_id);
