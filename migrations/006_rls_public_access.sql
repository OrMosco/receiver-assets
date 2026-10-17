-- Public read access for the website (Supabase anon key) and full access for service_role.
-- The table owner and a service_role with BYPASSRLS are not subject to these policies.
-- Do not FORCE ROW LEVEL SECURITY: migrations and seed run as the owner.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN NOINHERIT;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolsuper) THEN
    EXECUTE 'ALTER ROLE service_role BYPASSRLS';
  END IF;
END $$;

-- Lets the migration role SET ROLE in tests. Hosted Supabase already grants these.
DO $$
BEGIN
  GRANT anon, authenticated, service_role TO CURRENT_USER;
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
REVOKE CREATE ON SCHEMA public FROM anon, authenticated;

ALTER TABLE receivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriber_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;

-- security_invoker so the properties RLS policy filters the view too.
ALTER VIEW properties_with_days_left SET (security_invoker = true);

-- Name and firm only. Email and phone stay on the base table, which anon cannot read.
CREATE VIEW receivers_public
WITH (security_invoker = true) AS
SELECT id, name, law_firm
FROM receivers;

COMMENT ON VIEW receivers_public IS
  'Receivers exposed to the anon key: id, name, and law firm. Email and phone are omitted. Runs as the invoker so the receivers SELECT policy applies.';

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'receivers',
    'areas',
    'properties',
    'subscribers',
    'subscriber_preferences',
    'alerts',
    'schema_migrations'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', table_name || '_service_role_all', table_name);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL TO service_role USING (true) WITH CHECK (true)',
      table_name || '_service_role_all',
      table_name
    );
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

GRANT SELECT ON areas TO anon;
GRANT SELECT ON properties TO anon;
GRANT SELECT ON properties_with_days_left TO anon;
GRANT SELECT (id, name, law_firm) ON receivers TO anon;
GRANT SELECT ON receivers_public TO anon;
GRANT INSERT ON subscribers TO anon;
GRANT INSERT ON subscriber_preferences TO anon;

CREATE POLICY areas_anon_select
  ON areas
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY properties_anon_select
  ON properties
  FOR SELECT
  TO anon
  USING (status = 'active' AND NOT is_archived);

CREATE POLICY receivers_anon_select
  ON receivers
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY subscribers_anon_insert
  ON subscribers
  FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY subscriber_preferences_anon_insert
  ON subscriber_preferences
  FOR INSERT
  TO anon
  WITH CHECK (true);
