-- Signup for email alerts by city (docs/alerts-plan.md).
--
-- Before this migration anon inserted rows into subscribers and
-- subscriber_preferences directly (006). That let a caller learn whether an
-- address was already registered (a unique violation), and nothing recorded
-- consent or a confirmed address. From here:
--
-- - anon has no grant on either table. The signup form calls
--   subscribe_to_alerts(), which answers the same way for a new address and a
--   known one.
-- - A subscriber gets alerts only after confirming the address
--   (email_confirmed_at). The sender issues a one-time confirmation token with
--   issue_subscriber_confirmation() and emails it; the link calls
--   confirm_subscription(). Only a hash of the token is stored.
-- - Every alert email carries unsubscribe_token. unsubscribe_alerts() cancels.
-- - Consent is recorded: the version of the text the person agreed to, and when.
--
-- Existing subscribers are left unconfirmed: none of them confirmed an
-- address. The sender sends them a confirmation email before the first alert.

ALTER TABLE subscribers
  ALTER COLUMN name DROP NOT NULL,
  ADD COLUMN email_confirmed_at timestamptz,
  ADD COLUMN confirm_token_hash bytea,
  ADD COLUMN confirm_token_expires_at timestamptz,
  ADD COLUMN confirmation_sent_at timestamptz,
  ADD COLUMN unsubscribe_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN unsubscribed_at timestamptz,
  ADD COLUMN consent_version text,
  ADD COLUMN consented_at timestamptz,
  ADD CONSTRAINT subscribers_unsubscribe_token_unique UNIQUE (unsubscribe_token),
  ADD CONSTRAINT subscribers_consent_version_not_blank CHECK (
    consent_version IS NULL OR length(btrim(consent_version)) BETWEEN 1 AND 100
  ),
  ADD CONSTRAINT subscribers_token_pair CHECK (
    (confirm_token_hash IS NULL) = (confirm_token_expires_at IS NULL)
  );

-- One subscriber per address, whatever the letter case.
CREATE UNIQUE INDEX subscribers_email_lower_key ON subscribers (lower(email));
CREATE UNIQUE INDEX subscribers_confirm_token_hash_key
  ON subscribers (confirm_token_hash)
  WHERE confirm_token_hash IS NOT NULL;

COMMENT ON COLUMN subscribers.name IS
  'Optional. The signup form asks only for an email and cities.';
COMMENT ON COLUMN subscribers.email_confirmed_at IS
  'When the person clicked the confirmation link. Alerts are created only for confirmed, active subscribers.';
COMMENT ON COLUMN subscribers.confirm_token_hash IS
  'sha256 of the pending confirmation token. The token itself is only in the email.';
COMMENT ON COLUMN subscribers.confirmation_sent_at IS
  'Last time a confirmation token was issued. issue_subscriber_confirmation waits 24 hours between tokens.';
COMMENT ON COLUMN subscribers.unsubscribe_token IS
  'Goes into every alert email as the unsubscribe link. Not readable by anon.';
COMMENT ON COLUMN subscribers.consent_version IS
  'Version of the consent text shown next to the signup button, for example alerts-v1.';

-- Revoke the direct inserts from 006.
DROP POLICY IF EXISTS subscribers_anon_insert ON subscribers;
DROP POLICY IF EXISTS subscriber_preferences_anon_insert ON subscriber_preferences;
REVOKE INSERT ON subscribers FROM anon;
REVOKE INSERT ON subscriber_preferences FROM anon;

-- Signup. Returns nothing, so the answer never says whether the address was known.
-- A new address: an unconfirmed subscriber and one preference per area.
-- A known address that is not confirmed and active: preferences are replaced and
-- the person has to confirm again. A confirmed, active subscriber is not changed,
-- because the caller has not proved they own the address.
CREATE OR REPLACE FUNCTION subscribe_to_alerts(
  p_email text,
  p_area_ids uuid[],
  p_consent_version text,
  p_name text DEFAULT NULL,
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
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_name text := NULLIF(btrim(COALESCE(p_name, '')), '');
  v_consent text := NULLIF(btrim(COALESCE(p_consent_version, '')), '');
  v_areas uuid[];
  v_known integer;
  v_existing subscribers%ROWTYPE;
  v_subscriber_id uuid;
BEGIN
  IF length(v_email) > 320 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'invalid email' USING ERRCODE = '22023';
  END IF;
  IF v_consent IS NULL OR length(v_consent) > 100 THEN
    RAISE EXCEPTION 'consent is required' USING ERRCODE = '22023';
  END IF;
  IF v_name IS NOT NULL AND length(v_name) > 200 THEN
    RAISE EXCEPTION 'name is too long' USING ERRCODE = '22023';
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

  SELECT * INTO v_existing
  FROM subscribers
  WHERE lower(email) = v_email
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.email_confirmed_at IS NOT NULL
      AND v_existing.subscription_status = 'active'
    THEN
      RETURN;
    END IF;
    v_subscriber_id := v_existing.id;
    UPDATE subscribers
    SET
      name = COALESCE(v_name, name),
      subscription_status = 'active',
      email_confirmed_at = NULL,
      unsubscribed_at = NULL,
      consent_version = v_consent,
      consented_at = now()
    WHERE id = v_subscriber_id;
    DELETE FROM subscriber_preferences WHERE subscriber_id = v_subscriber_id;
  ELSE
    BEGIN
      INSERT INTO subscribers (name, email, preferred_channel, consent_version, consented_at)
      VALUES (v_name, v_email, 'email', v_consent, now())
      RETURNING id INTO v_subscriber_id;
    EXCEPTION WHEN unique_violation THEN
      -- A second signup for the same address in the same instant. Same answer.
      RETURN;
    END;
  END IF;

  INSERT INTO subscriber_preferences (subscriber_id, area_id, property_type, min_price, max_price)
  SELECT v_subscriber_id, area_id, p_property_type, p_min_price, p_max_price
  FROM unnest(v_areas) AS area_id;
END;
$$;

COMMENT ON FUNCTION subscribe_to_alerts(text, uuid[], text, text, property_type, numeric, numeric) IS
  'Alert signup for the website (anon). Same answer for a new and a known address. SQLSTATE 22023 for invalid input.';

-- For the sender only. Returns a new confirmation token for an unconfirmed,
-- active subscriber and stores its hash, or NULL when there is nothing to send:
-- already confirmed, cancelled, or a token issued less than 24 hours ago.
-- The 24-hour gap stops the form being used to flood someone else's inbox.
CREATE OR REPLACE FUNCTION issue_subscriber_confirmation(p_subscriber_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
BEGIN
  UPDATE subscribers
  SET
    confirm_token_hash = sha256(convert_to(v_token, 'UTF8')),
    confirm_token_expires_at = now() + interval '7 days',
    confirmation_sent_at = now()
  WHERE id = p_subscriber_id
    AND email_confirmed_at IS NULL
    AND subscription_status = 'active'
    AND (confirmation_sent_at IS NULL OR confirmation_sent_at <= now() - interval '24 hours');
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN v_token;
END;
$$;

COMMENT ON FUNCTION issue_subscriber_confirmation(uuid) IS
  'service_role only. New confirmation token (7 days), or NULL when confirmed, cancelled, or issued in the last 24 hours.';

-- The confirmation link. True when the token was valid and is now used.
CREATE OR REPLACE FUNCTION confirm_subscription(p_token text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;
  UPDATE subscribers
  SET
    email_confirmed_at = now(),
    confirm_token_hash = NULL,
    confirm_token_expires_at = NULL
  WHERE confirm_token_hash = sha256(convert_to(p_token, 'UTF8'))
    AND confirm_token_expires_at > now()
    AND subscription_status = 'active';
  RETURN FOUND;
END;
$$;

COMMENT ON FUNCTION confirm_subscription(text) IS
  'Confirmation link (anon). Marks the address confirmed and spends the token. False for an unknown, used, or expired token.';

-- The unsubscribe link. True for a known token, including one already used,
-- so a second click shows the same page.
CREATE OR REPLACE FUNCTION unsubscribe_alerts(p_token uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_token IS NULL THEN
    RETURN false;
  END IF;
  UPDATE subscribers
  SET
    subscription_status = 'cancelled',
    unsubscribed_at = COALESCE(unsubscribed_at, now()),
    confirm_token_hash = NULL,
    confirm_token_expires_at = NULL
  WHERE unsubscribe_token = p_token;
  RETURN FOUND;
END;
$$;

COMMENT ON FUNCTION unsubscribe_alerts(uuid) IS
  'Unsubscribe link (anon). Cancels the subscription. True for a known token.';

-- Alerts only for confirmed addresses. Otherwise the same as 005.
CREATE OR REPLACE FUNCTION create_alerts_for_property(p_property_id uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  inserted_count integer;
BEGIN
  INSERT INTO alerts (property_id, subscriber_id, channel)
  SELECT prop.id, sub.id, sub.preferred_channel
  FROM properties prop
  JOIN subscribers sub
    ON sub.subscription_status = 'active'
    AND sub.email_confirmed_at IS NOT NULL
  JOIN subscriber_preferences pref ON pref.subscriber_id = sub.id
  WHERE prop.id = p_property_id
    AND prop.status = 'active'
    AND NOT prop.is_archived
    AND preference_matches_property(pref, prop)
  GROUP BY prop.id, sub.id, sub.preferred_channel
  ON CONFLICT (property_id, subscriber_id) DO NOTHING;

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

COMMENT ON FUNCTION create_alerts_for_property(uuid) IS
  'Pending alerts for active, confirmed subscribers whose preferences match an active listing. One alert per property and subscriber.';

-- Functions are executable by PUBLIC by default. Narrow each one.
REVOKE ALL ON FUNCTION subscribe_to_alerts(text, uuid[], text, text, property_type, numeric, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION issue_subscriber_confirmation(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION confirm_subscription(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION unsubscribe_alerts(uuid) FROM PUBLIC;

DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION subscribe_to_alerts(text, uuid[], text, text, property_type, numeric, numeric) TO %I',
        role_name
      );
      EXECUTE format('GRANT EXECUTE ON FUNCTION confirm_subscription(text) TO %I', role_name);
      EXECUTE format('GRANT EXECUTE ON FUNCTION unsubscribe_alerts(uuid) TO %I', role_name);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION issue_subscriber_confirmation(uuid) TO service_role;
  END IF;
END $$;
