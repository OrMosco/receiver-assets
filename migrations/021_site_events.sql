-- First-party product analytics (docs/analytics.md).
--
-- Page views and traffic sources come from Vercel Web Analytics. This table
-- holds the business events that Vercel does not attribute to a listing:
-- a property page view, a click on the law firm's email or phone, a document
-- opened, an alert signup. Counted per property, those are the numbers to show
-- a law firm in Phase 4.
--
-- No personal data: no IP address, no user agent, no cookie or visitor id.
-- The website writes through track_site_event() with the anon key. Only admins
-- (and service_role) read.

CREATE TABLE site_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event text NOT NULL,
  property_id uuid REFERENCES properties (id) ON DELETE RESTRICT,
  path text,
  referrer_host text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT site_events_event_known CHECK (
    event IN (
      'property_view',
      'contact_email_click',
      'contact_phone_click',
      'document_open',
      'alert_signup',
      'alert_confirmed',
      'alert_unsubscribed'
    )
  ),
  CONSTRAINT site_events_property_required CHECK (
    (event IN ('property_view', 'contact_email_click', 'contact_phone_click', 'document_open'))
    = (property_id IS NOT NULL)
  ),
  CONSTRAINT site_events_path_length CHECK (path IS NULL OR length(path) <= 300),
  CONSTRAINT site_events_referrer_host_format CHECK (
    referrer_host IS NULL OR referrer_host ~ '^[a-z0-9.-]{1,255}$'
  )
);

COMMENT ON TABLE site_events IS
  'Business events from the website, without personal data. Written by track_site_event (anon), read by admins.';
COMMENT ON COLUMN site_events.referrer_host IS
  'Host of an external referrer only (google.com), never the full URL.';

CREATE INDEX site_events_created_at_idx ON site_events (created_at);
CREATE INDEX site_events_property_idx ON site_events (property_id, event, created_at)
  WHERE property_id IS NOT NULL;

ALTER TABLE site_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON site_events FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON site_events FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON site_events FROM authenticated;
    GRANT SELECT ON site_events TO authenticated;
    CREATE POLICY site_events_admin_select ON site_events
      FOR SELECT TO authenticated USING (is_admin());
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    REVOKE ALL ON site_events FROM service_role;
    GRANT SELECT ON site_events TO service_role;
    CREATE POLICY site_events_service_role_select ON site_events
      FOR SELECT TO service_role USING (true);
  END IF;
END $$;

-- The only write path. An unknown event or a malformed value raises 22023.
-- An event about a listing that is not public (pending, archived, unknown id)
-- is dropped silently, so the endpoint does not reveal which ids exist.
CREATE OR REPLACE FUNCTION track_site_event(
  p_event text,
  p_property_id uuid DEFAULT NULL,
  p_path text DEFAULT NULL,
  p_referrer_host text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_host text := NULLIF(lower(btrim(COALESCE(p_referrer_host, ''))), '');
BEGIN
  IF p_property_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM properties
    WHERE id = p_property_id AND status = 'active' AND NOT is_archived
  ) THEN
    RETURN;
  END IF;

  BEGIN
    INSERT INTO site_events (event, property_id, path, referrer_host)
    VALUES (p_event, p_property_id, left(p_path, 300), v_host);
  EXCEPTION WHEN check_violation THEN
    RAISE EXCEPTION 'invalid event' USING ERRCODE = '22023';
  END;
END;
$$;

COMMENT ON FUNCTION track_site_event(text, uuid, text, text) IS
  'Website analytics (anon). Records one event; events about a non-public listing are dropped.';

REVOKE ALL ON FUNCTION track_site_event(text, uuid, text, text) FROM PUBLIC;

DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION track_site_event(text, uuid, text, text) TO %I', role_name);
    END IF;
  END LOOP;
END $$;

-- Daily counts per listing and law firm: the Phase 4 report.
-- Runs as the owner, because a logged-in admin has no row policy on properties
-- and would see no law firm. The WHERE clause keeps it to admins and non-API
-- sessions (service_role, the owner); anon has no grant at all.
CREATE VIEW site_event_daily
WITH (security_barrier = true, security_invoker = false) AS
SELECT
  (e.created_at AT TIME ZONE 'Asia/Jerusalem')::date AS day,
  e.event,
  e.property_id,
  p.law_firm,
  p.city,
  count(*)::integer AS events
FROM site_events e
LEFT JOIN properties p ON p.id = e.property_id
WHERE current_user NOT IN ('anon', 'authenticated') OR is_admin()
GROUP BY 1, 2, 3, 4, 5;

COMMENT ON VIEW site_event_daily IS
  'Events per Israel-time day, event, listing, and law firm. Admins, service_role, and the owner only.';

REVOKE ALL ON site_event_daily FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON site_event_daily FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON site_event_daily FROM authenticated;
    GRANT SELECT ON site_event_daily TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    REVOKE ALL ON site_event_daily FROM service_role;
    GRANT SELECT ON site_event_daily TO service_role;
  END IF;
END $$;
