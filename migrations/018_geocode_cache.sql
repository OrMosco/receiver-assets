-- Free geocoding cache. Apply after 017_property_photos.sql (filename order).
--
-- Decision of 05/11/2026: the paid Mapbox Permanent Geocoding is replaced.
-- Mapbox stays on the website for map tiles only. The geocoder (npm run geocode)
-- now uses free sources:
--   1. Survey of Israel parcels (open.govmap.gov.il WFS) by block and parcel.
--   2. OpenStreetMap Nominatim for the address, at most one request per second.
-- An address point is kept only inside the city polygon from a local
-- boundaries file. Nothing here calls a paid service.
--
-- geocode_cache keeps each provider answer, found or not found, so a parcel
-- or an address is requested once. Errors and timeouts are not stored.
-- The city check is not stored either: it runs again on every attempt, so an
-- updated boundaries file applies to cached answers. Delete a row to request
-- that lookup again.
--
-- Not touched: properties (016) columns, constraints, the publication guard,
-- and properties_with_days_left. Only the geo_source column comment changes.

CREATE TABLE geocode_cache (
  provider text NOT NULL,
  lookup_key text NOT NULL,
  found boolean NOT NULL,
  lat double precision,
  lng double precision,
  geo_precision text,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, lookup_key),
  CONSTRAINT geocode_cache_provider_check CHECK (provider IN ('govmap', 'nominatim')),
  CONSTRAINT geocode_cache_key_length CHECK (char_length(lookup_key) BETWEEN 1 AND 1000),
  CONSTRAINT geocode_cache_precision_check CHECK (geo_precision IN ('parcel', 'street', 'city')),
  CONSTRAINT geocode_cache_answer_shape CHECK (
    (found AND lat IS NOT NULL AND lng IS NOT NULL AND geo_precision IS NOT NULL)
    OR (NOT found AND lat IS NULL AND lng IS NULL AND geo_precision IS NULL)
  ),
  CONSTRAINT geocode_cache_lat_range CHECK (lat IS NULL OR (lat >= -90 AND lat <= 90)),
  CONSTRAINT geocode_cache_lng_range CHECK (lng IS NULL OR (lng >= -180 AND lng <= 180))
);

COMMENT ON TABLE geocode_cache IS
  'One row per provider lookup (govmap: gush/helka, nominatim: normalized address|city). Found or not found. Errors are not cached. Internal: anon and authenticated have no access.';
COMMENT ON COLUMN geocode_cache.lookup_key IS
  'govmap: "<gush>/<helka>". nominatim: normalized address and city joined by "|".';
COMMENT ON COLUMN geocode_cache.found IS
  'false means the provider answered and had no usable result. The geocoder does not ask again.';

COMMENT ON COLUMN properties.geo_source IS
  'How lat/lng were chosen: parcel (Survey of Israel centroid), address (OpenStreetMap Nominatim since 018, earlier Mapbox; accepted only inside the city polygon), or manual. Null when the point is unset. manual is never overwritten by the geocoder. Not on the public view, and anon has no SELECT.';

ALTER TABLE geocode_cache ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON geocode_cache FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON geocode_cache TO service_role;

CREATE POLICY geocode_cache_service_all
  ON geocode_cache
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
