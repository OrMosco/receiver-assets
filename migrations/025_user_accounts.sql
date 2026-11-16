-- User accounts on the website (docs/user-accounts.md).
--
-- Sign-in is Supabase Auth: Google, or a one-time code by email. The functions
-- below trust an account's email only once Supabase has confirmed it
-- (auth.users.email_confirmed_at), so an account's alerts need no separate
-- confirmation, and an unconfirmed signup cannot read, claim, or cancel a
-- subscription by email. "Confirm email" must stay ON in Supabase Auth: with it
-- off, Supabase marks every new email as confirmed (docs/user-accounts.md).
--
--   1. profiles: name only, one row per auth user. No phone number is stored.
--   2. Alerts in the account: subscribers.user_id, and my_alerts /
--      save_my_alerts / stop_my_alerts. A signup from the anonymous form with the
--      same email is claimed by the account.
--   3. user_favorites: saved listings, synced across devices.
--   4. property_follows and property_updates: follow a listing; a change to its
--      deadline, minimum price, or status is logged, and the bots send it
--      (follow_outbox / mark_follows_sent, like the alerts outbox in 022).
--
-- Every table is private to its owner through row security. Supabase grants new
-- tables and functions to anon and authenticated by default, so each grant
-- below is revoked from them explicitly first (see 023).

-- ---------------------------------------------------------------------------
-- 0. The signed-in user's confirmed email
-- ---------------------------------------------------------------------------

-- Reads auth.users, not the JWT: the email claim is set even before the address
-- is confirmed, so it does not prove the caller owns it. SECURITY DEFINER because
-- authenticated cannot read auth.users; it returns only the caller's own row.
-- Without an auth schema (a bare local database) it returns null, so the account
-- functions refuse every caller.
CREATE OR REPLACE FUNCTION request_user_email()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := request_user_id();
  value text;
BEGIN
  IF v_uid IS NULL OR to_regclass('auth.users') IS NULL THEN
    RETURN NULL;
  END IF;
  EXECUTE 'SELECT lower(btrim(email)) FROM auth.users WHERE id = $1 AND email_confirmed_at IS NOT NULL'
    INTO value
    USING v_uid;
  IF value IS NULL OR value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RETURN NULL;
  END IF;
  RETURN value;
END;
$$;

COMMENT ON FUNCTION request_user_email() IS
  'Lowercased email of the signed-in user from auth.users, only when Supabase has confirmed it (email_confirmed_at). Null otherwise, and null without an auth schema.';

-- ---------------------------------------------------------------------------
-- 1. profiles
-- ---------------------------------------------------------------------------

CREATE TABLE profiles (
  user_id uuid PRIMARY KEY,
  email text NOT NULL,
  full_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_email_format CHECK (email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  CONSTRAINT profiles_full_name_length CHECK (full_name IS NULL OR length(btrim(full_name)) BETWEEN 1 AND 200)
);

COMMENT ON TABLE profiles IS
  'One row per signed-in user: the confirmed sign-in email and an optional name. No phone number, by policy. Written only through ensure_my_profile and save_my_profile.';

CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Account alerts
-- ---------------------------------------------------------------------------

ALTER TABLE subscribers
  ADD COLUMN user_id uuid,
  ADD CONSTRAINT subscribers_user_id_unique UNIQUE (user_id);

COMMENT ON COLUMN subscribers.user_id IS
  'The website account that manages this subscription, if any. Set by save_my_alerts.';

-- ---------------------------------------------------------------------------
-- 3. Favorites and 4. follows
-- ---------------------------------------------------------------------------

CREATE TABLE user_favorites (
  user_id uuid NOT NULL,
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, property_id)
);

COMMENT ON TABLE user_favorites IS
  'Listings a user saved (the heart). Each user reads and writes only their own rows.';

CREATE TABLE property_updates (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE RESTRICT,
  changes jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT property_updates_changes_object CHECK (jsonb_typeof(changes) = 'object' AND changes <> '{}'::jsonb)
);

COMMENT ON TABLE property_updates IS
  'Changes a follower should hear about on a public listing: auction_at, min_price, status, is_archived. {"field": {"old": ..., "new": ...}}. Written by a trigger.';

CREATE INDEX property_updates_property_idx ON property_updates (property_id, id);

CREATE TABLE property_follows (
  user_id uuid NOT NULL,
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_sent_update_id bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, property_id)
);

COMMENT ON TABLE property_follows IS
  'A user follows a listing. last_sent_update_id is the last property_updates row already emailed; it starts at the newest row when the follow is created, so old changes are not sent.';
COMMENT ON COLUMN property_follows.last_sent_update_id IS
  'Set by the database on insert and by mark_follows_sent. Users cannot write it.';

CREATE OR REPLACE FUNCTION property_follows_start_at_now()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.last_sent_update_id := COALESCE((SELECT max(id) FROM property_updates), 0);
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER property_follows_start_at_now
  BEFORE INSERT ON property_follows
  FOR EACH ROW
  EXECUTE FUNCTION property_follows_start_at_now();

-- Logs a change a follower cares about, on a listing that was public before it.
CREATE OR REPLACE FUNCTION properties_log_follow_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  changes jsonb := '{}'::jsonb;
BEGIN
  IF OLD.status <> 'active' OR OLD.is_archived THEN
    RETURN NULL;
  END IF;
  IF NEW.auction_at IS DISTINCT FROM OLD.auction_at THEN
    changes := changes || jsonb_build_object('auction_at', jsonb_build_object('old', OLD.auction_at, 'new', NEW.auction_at));
  END IF;
  IF NEW.min_price IS DISTINCT FROM OLD.min_price THEN
    changes := changes || jsonb_build_object('min_price', jsonb_build_object('old', OLD.min_price, 'new', NEW.min_price));
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    changes := changes || jsonb_build_object('status', jsonb_build_object('old', OLD.status, 'new', NEW.status));
  END IF;
  IF NEW.is_archived IS DISTINCT FROM OLD.is_archived THEN
    changes := changes || jsonb_build_object('is_archived', jsonb_build_object('old', OLD.is_archived, 'new', NEW.is_archived));
  END IF;
  IF changes <> '{}'::jsonb THEN
    INSERT INTO property_updates (property_id, changes) VALUES (NEW.id, changes);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER properties_log_follow_update
  AFTER UPDATE OF auction_at, min_price, status, is_archived ON properties
  FOR EACH ROW
  EXECUTE FUNCTION properties_log_follow_update();

-- Foreign keys to auth.users where it exists (hosted Supabase). The local test
-- database has no auth schema, as in 010.
DO $$
BEGIN
  IF to_regclass('auth.users') IS NULL THEN
    RAISE NOTICE 'auth.users is absent; account tables have no foreign key to it';
    RETURN;
  END IF;
  ALTER TABLE profiles
    ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;
  ALTER TABLE user_favorites
    ADD CONSTRAINT user_favorites_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;
  ALTER TABLE property_follows
    ADD CONSTRAINT property_follows_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;
  ALTER TABLE subscribers
    ADD CONSTRAINT subscribers_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE SET NULL;
END $$;

-- ---------------------------------------------------------------------------
-- Row security and grants
-- ---------------------------------------------------------------------------

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_updates ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  role_name text;
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['profiles', 'user_favorites', 'property_follows', 'property_updates']
  LOOP
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', table_name);
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']
    LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON %I FROM %I', table_name, role_name);
      END IF;
    END LOOP;
  END LOOP;
  REVOKE ALL ON SEQUENCE property_updates_id_seq FROM PUBLIC;
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON SEQUENCE property_updates_id_seq FROM %I', role_name);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT ON profiles TO authenticated;
    GRANT SELECT, DELETE ON user_favorites TO authenticated;
    GRANT INSERT (user_id, property_id) ON user_favorites TO authenticated;
    GRANT SELECT, DELETE ON property_follows TO authenticated;
    GRANT INSERT (user_id, property_id) ON property_follows TO authenticated;

    CREATE POLICY profiles_own_select ON profiles
      FOR SELECT TO authenticated USING (user_id = request_user_id());
    CREATE POLICY user_favorites_own_select ON user_favorites
      FOR SELECT TO authenticated USING (user_id = request_user_id());
    CREATE POLICY user_favorites_own_insert ON user_favorites
      FOR INSERT TO authenticated WITH CHECK (user_id = request_user_id());
    CREATE POLICY user_favorites_own_delete ON user_favorites
      FOR DELETE TO authenticated USING (user_id = request_user_id());
    CREATE POLICY property_follows_own_select ON property_follows
      FOR SELECT TO authenticated USING (user_id = request_user_id());
    CREATE POLICY property_follows_own_insert ON property_follows
      FOR INSERT TO authenticated WITH CHECK (user_id = request_user_id());
    CREATE POLICY property_follows_own_delete ON property_follows
      FOR DELETE TO authenticated USING (user_id = request_user_id());
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT ON profiles, user_favorites, property_follows, property_updates TO service_role;
    CREATE POLICY profiles_service_select ON profiles FOR SELECT TO service_role USING (true);
    CREATE POLICY user_favorites_service_select ON user_favorites FOR SELECT TO service_role USING (true);
    CREATE POLICY property_follows_service_select ON property_follows FOR SELECT TO service_role USING (true);
    CREATE POLICY property_updates_service_select ON property_updates FOR SELECT TO service_role USING (true);
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Functions for the signed-in user
-- ---------------------------------------------------------------------------

-- Creates or refreshes the caller's profile from the JWT. Called after sign-in.
CREATE OR REPLACE FUNCTION ensure_my_profile()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := request_user_id();
  v_email text := request_user_email();
BEGIN
  IF v_uid IS NULL OR v_email IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501';
  END IF;
  INSERT INTO profiles (user_id, email)
  VALUES (v_uid, v_email)
  ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email
  WHERE profiles.email IS DISTINCT FROM EXCLUDED.email;
END;
$$;

CREATE OR REPLACE FUNCTION save_my_profile(p_full_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := NULLIF(btrim(COALESCE(p_full_name, '')), '');
BEGIN
  PERFORM ensure_my_profile();
  BEGIN
    UPDATE profiles SET full_name = v_name WHERE user_id = request_user_id();
  EXCEPTION WHEN check_violation THEN
    RAISE EXCEPTION 'invalid name' USING ERRCODE = '22023';
  END;
END;
$$;

-- The caller's alert subscription: by account, or an anonymous signup with the
-- same email that the account has not claimed yet. No row when there is none.
CREATE OR REPLACE FUNCTION my_alerts()
RETURNS TABLE (
  status subscription_status,
  confirmed boolean,
  frequency alert_frequency,
  area_ids uuid[],
  property_type property_type,
  min_price numeric,
  max_price numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    s.subscription_status,
    s.email_confirmed_at IS NOT NULL,
    s.alert_frequency,
    COALESCE(array_agg(p.area_id ORDER BY p.area_id) FILTER (WHERE p.area_id IS NOT NULL), '{}'),
    min(p.property_type::text)::property_type,
    min(p.min_price),
    min(p.max_price)
  FROM subscribers s
  LEFT JOIN subscriber_preferences p ON p.subscriber_id = s.id
  WHERE request_user_id() IS NOT NULL
    AND (
      s.user_id = request_user_id()
      OR (s.user_id IS NULL AND lower(s.email) = request_user_email())
    )
  GROUP BY s.id
  ORDER BY (s.user_id IS NOT NULL) DESC
  LIMIT 1;
$$;

-- Saves the caller's alerts. Supabase confirmed the email (request_user_email),
-- so the subscription is confirmed at once. Claims an anonymous signup with the same email.
CREATE OR REPLACE FUNCTION save_my_alerts(
  p_area_ids uuid[],
  p_frequency alert_frequency,
  p_consent_version text,
  p_property_type property_type DEFAULT NULL,
  p_min_price numeric DEFAULT NULL,
  p_max_price numeric DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := request_user_id();
  v_email text := request_user_email();
  v_consent text := NULLIF(btrim(COALESCE(p_consent_version, '')), '');
  v_areas uuid[];
  v_known integer;
  v_subscriber subscribers%ROWTYPE;
  v_name text;
BEGIN
  IF v_uid IS NULL OR v_email IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501';
  END IF;
  IF v_consent IS NULL OR length(v_consent) > 100 THEN
    RAISE EXCEPTION 'consent is required' USING ERRCODE = '22023';
  END IF;
  IF p_min_price < 0 OR p_max_price < 0 OR p_min_price > p_max_price THEN
    RAISE EXCEPTION 'invalid price range' USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(array_agg(DISTINCT area_id), '{}')
  INTO v_areas
  FROM unnest(COALESCE(p_area_ids, '{}'::uuid[])) AS area_id
  WHERE area_id IS NOT NULL;
  IF cardinality(v_areas) = 0 OR cardinality(v_areas) > 30 THEN
    RAISE EXCEPTION 'choose between 1 and 30 areas' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO v_known FROM areas WHERE id = ANY (v_areas);
  IF v_known <> cardinality(v_areas) THEN
    RAISE EXCEPTION 'unknown area' USING ERRCODE = '22023';
  END IF;

  PERFORM ensure_my_profile();
  SELECT full_name INTO v_name FROM profiles WHERE user_id = v_uid;

  SELECT * INTO v_subscriber FROM subscribers WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    SELECT * INTO v_subscriber FROM subscribers WHERE lower(email) = v_email FOR UPDATE;
    IF FOUND AND v_subscriber.user_id IS NOT NULL AND v_subscriber.user_id <> v_uid THEN
      RAISE EXCEPTION 'this email belongs to another account' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_subscriber.id IS NULL THEN
    INSERT INTO subscribers (
      user_id, name, email, preferred_channel, email_confirmed_at,
      consent_version, consented_at, alert_frequency
    ) VALUES (v_uid, v_name, v_email, 'email', now(), v_consent, now(), COALESCE(p_frequency, 'immediate'))
    RETURNING * INTO v_subscriber;
  ELSE
    UPDATE subscribers
    SET
      user_id = v_uid,
      email = v_email,
      name = COALESCE(v_name, name),
      subscription_status = 'active',
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      unsubscribed_at = NULL,
      confirm_token_hash = NULL,
      confirm_token_expires_at = NULL,
      consent_version = v_consent,
      consented_at = now(),
      alert_frequency = COALESCE(p_frequency, alert_frequency)
    WHERE id = v_subscriber.id;
    DELETE FROM subscriber_preferences WHERE subscriber_id = v_subscriber.id;
  END IF;

  INSERT INTO subscriber_preferences (subscriber_id, area_id, property_type, min_price, max_price)
  SELECT v_subscriber.id, area_id, p_property_type, p_min_price, p_max_price
  FROM unnest(v_areas) AS area_id;
END;
$$;

CREATE OR REPLACE FUNCTION stop_my_alerts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF request_user_id() IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501';
  END IF;
  -- request_user_email() is null for an unconfirmed email, so such a caller
  -- reaches only a subscription already linked to the account.
  UPDATE subscribers
  SET subscription_status = 'cancelled', unsubscribed_at = COALESCE(unsubscribed_at, now())
  WHERE user_id = request_user_id()
    OR (user_id IS NULL AND lower(email) = request_user_email());
END;
$$;

-- ---------------------------------------------------------------------------
-- The follow outbox, for the bots (as alert_outbox in 022)
-- ---------------------------------------------------------------------------

-- One row per user with new changes on listings they follow. Read-only.
CREATE OR REPLACE FUNCTION follow_outbox(p_limit integer DEFAULT 100)
RETURNS TABLE (user_id uuid, email text, name text, up_to_update_id bigint, items jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH pending AS (
    SELECT f.user_id, u.id AS update_id, u.property_id, u.changes, u.created_at
    FROM property_follows f
    JOIN property_updates u ON u.property_id = f.property_id AND u.id > f.last_sent_update_id
  )
  SELECT
    pr.user_id,
    pr.email,
    pr.full_name,
    max(pd.update_id),
    jsonb_agg(
      jsonb_build_object(
        'update_id', pd.update_id,
        'property_id', p.id,
        'name', p.name,
        'address', p.address,
        'city', p.city,
        'property_type', p.property_type,
        'changes', pd.changes,
        'at', pd.created_at
      )
      ORDER BY pd.update_id
    )
  FROM pending pd
  JOIN profiles pr ON pr.user_id = pd.user_id
  JOIN properties p ON p.id = pd.property_id
  GROUP BY pr.user_id, pr.email, pr.full_name
  ORDER BY min(pd.update_id)
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 100), 1000));
$$;

CREATE OR REPLACE FUNCTION mark_follows_sent(p_user_id uuid, p_up_to_update_id bigint)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE property_follows
  SET last_sent_update_id = p_up_to_update_id
  WHERE user_id = p_user_id AND last_sent_update_id < p_up_to_update_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

COMMENT ON FUNCTION follow_outbox(integer) IS
  'service_role and owner. Per user: changes on followed listings not yet emailed. Read-only.';
COMMENT ON FUNCTION mark_follows_sent(uuid, bigint) IS
  'service_role and owner. After the email went out: moves the user''s follows past up_to_update_id.';

-- ---------------------------------------------------------------------------
-- Function grants: revoke from everyone, then grant exactly
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  role_name text;
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'request_user_email()',
    'property_follows_start_at_now()',
    'properties_log_follow_update()',
    'ensure_my_profile()',
    'save_my_profile(text)',
    'my_alerts()',
    'save_my_alerts(uuid[], alert_frequency, text, property_type, numeric, numeric)',
    'stop_my_alerts()',
    'follow_outbox(integer)',
    'mark_follows_sent(uuid, bigint)'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn);
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']
    LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', fn, role_name);
      END IF;
    END LOOP;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    -- Row policies call request_user_id() (010) as the caller. It returns only the caller's own id.
    GRANT EXECUTE ON FUNCTION request_user_id() TO authenticated;
    GRANT EXECUTE ON FUNCTION request_user_email() TO authenticated;
    GRANT EXECUTE ON FUNCTION ensure_my_profile() TO authenticated;
    GRANT EXECUTE ON FUNCTION save_my_profile(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION my_alerts() TO authenticated;
    GRANT EXECUTE ON FUNCTION save_my_alerts(uuid[], alert_frequency, text, property_type, numeric, numeric) TO authenticated;
    GRANT EXECUTE ON FUNCTION stop_my_alerts() TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION follow_outbox(integer) TO service_role;
    GRANT EXECUTE ON FUNCTION mark_follows_sent(uuid, bigint) TO service_role;
  END IF;
END $$;
