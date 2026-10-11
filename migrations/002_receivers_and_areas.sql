-- Lawyers / law firms that run receiver sales, and the city/neighborhood catalog.

CREATE TABLE receivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  law_firm text NOT NULL,
  email text NOT NULL,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT receivers_name_not_blank CHECK (length(btrim(name)) > 0),
  CONSTRAINT receivers_law_firm_not_blank CHECK (length(btrim(law_firm)) > 0),
  CONSTRAINT receivers_email_format CHECK (
    email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  CONSTRAINT receivers_email_unique UNIQUE (email)
);

COMMENT ON TABLE receivers IS
  'Lawyers and law firms that conduct receiver sales (כונס נכסים).';

CREATE TRIGGER receivers_set_updated_at
  BEFORE UPDATE ON receivers
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TABLE areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city text NOT NULL,
  neighborhood text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT areas_city_not_blank CHECK (length(btrim(city)) > 0),
  CONSTRAINT areas_neighborhood_not_blank CHECK (
    neighborhood IS NULL OR length(btrim(neighborhood)) > 0
  )
);

COMMENT ON TABLE areas IS
  'Normalized cities and neighborhoods. neighborhood NULL means the whole city.';
COMMENT ON COLUMN areas.neighborhood IS
  'NULL is the city-wide area. A named neighborhood matches only that area.';

-- One city-wide row per city, and one row per neighborhood spelling.
CREATE UNIQUE INDEX areas_city_neighborhood_uidx
  ON areas (lower(btrim(city)), lower(btrim(coalesce(neighborhood, ''))));
