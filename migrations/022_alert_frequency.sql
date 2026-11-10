-- Alert frequency and the outbox the bots send from (docs/alerts-plan.md).
--
-- The subscriber chooses how often to hear about new listings: immediate,
-- daily, or weekly. For now the email is sent by the bots: Bobo runs
-- `npm run alerts:outbox` to get the messages that are due, Shalom sends them
-- from the dedicated mailbox, and Bobo records them with `npm run alerts:mark`.
-- Later a scheduled job on our own domain replaces the bots and calls the same
-- functions.

CREATE TYPE alert_frequency AS ENUM ('immediate', 'daily', 'weekly');

ALTER TABLE subscribers
  ADD COLUMN alert_frequency alert_frequency NOT NULL DEFAULT 'immediate',
  ADD COLUMN last_alert_email_at timestamptz;

COMMENT ON COLUMN subscribers.alert_frequency IS
  'immediate: at the next send run after the listing goes live. daily: at most one email per Israel calendar day. weekly: at most one email in 6 days.';
COMMENT ON COLUMN subscribers.last_alert_email_at IS
  'When the last alert email to this subscriber was recorded as sent. Drives the daily and weekly gaps.';

ALTER TABLE alerts
  ADD COLUMN attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN last_error text,
  ADD CONSTRAINT alerts_attempts_nonnegative CHECK (attempts >= 0),
  ADD CONSTRAINT alerts_last_error_length CHECK (last_error IS NULL OR length(last_error) <= 500);

-- The signup gains the frequency. Same rules as 020 otherwise.
DROP FUNCTION subscribe_to_alerts(text, uuid[], text, text, property_type, numeric, numeric);

CREATE FUNCTION subscribe_to_alerts(
  p_email text,
  p_area_ids uuid[],
  p_consent_version text,
  p_name text DEFAULT NULL,
  p_property_type property_type DEFAULT NULL,
  p_min_price numeric DEFAULT NULL,
  p_max_price numeric DEFAULT NULL,
  p_frequency alert_frequency DEFAULT 'immediate'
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
  v_frequency alert_frequency := COALESCE(p_frequency, 'immediate');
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
      consented_at = now(),
      alert_frequency = v_frequency
    WHERE id = v_subscriber_id;
    DELETE FROM subscriber_preferences WHERE subscriber_id = v_subscriber_id;
  ELSE
    BEGIN
      INSERT INTO subscribers (name, email, preferred_channel, consent_version, consented_at, alert_frequency)
      VALUES (v_name, v_email, 'email', v_consent, now(), v_frequency)
      RETURNING id INTO v_subscriber_id;
    EXCEPTION WHEN unique_violation THEN
      RETURN;
    END;
  END IF;

  INSERT INTO subscriber_preferences (subscriber_id, area_id, property_type, min_price, max_price)
  SELECT v_subscriber_id, area_id, p_property_type, p_min_price, p_max_price
  FROM unnest(v_areas) AS area_id;
END;
$$;

COMMENT ON FUNCTION subscribe_to_alerts(text, uuid[], text, text, property_type, numeric, numeric, alert_frequency) IS
  'Alert signup for the website (anon). Same answer for a new and a known address. SQLSTATE 22023 for invalid input.';

-- True when an alert email to this subscriber may go out at p_now.
CREATE OR REPLACE FUNCTION alert_email_due(
  p_frequency alert_frequency,
  p_last_sent timestamptz,
  p_now timestamptz
)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT CASE p_frequency
    WHEN 'immediate' THEN true
    WHEN 'daily' THEN
      p_last_sent IS NULL
      OR (p_last_sent AT TIME ZONE 'Asia/Jerusalem')::date < (p_now AT TIME ZONE 'Asia/Jerusalem')::date
    WHEN 'weekly' THEN
      p_last_sent IS NULL OR p_last_sent <= p_now - interval '6 days'
  END;
$$;

-- Alert emails that are due: one row per subscriber, with every pending alert
-- whose listing is still public. Read-only.
CREATE OR REPLACE FUNCTION alert_outbox(p_now timestamptz DEFAULT now(), p_limit integer DEFAULT 100)
RETURNS TABLE (
  subscriber_id uuid,
  email text,
  name text,
  frequency alert_frequency,
  unsubscribe_token uuid,
  alert_ids uuid[],
  listings jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    s.id,
    s.email,
    s.name,
    s.alert_frequency,
    s.unsubscribe_token,
    array_agg(a.id ORDER BY p.auction_at NULLS LAST, a.created_at),
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'address', p.address,
        'city', p.city,
        'property_type', p.property_type,
        'min_price', p.min_price,
        'auction_at', p.auction_at,
        'law_firm', p.law_firm
      )
      ORDER BY p.auction_at NULLS LAST, a.created_at
    )
  FROM subscribers s
  JOIN alerts a ON a.subscriber_id = s.id AND a.status = 'pending'
  JOIN properties p ON p.id = a.property_id AND p.status = 'active' AND NOT p.is_archived
  WHERE s.subscription_status = 'active'
    AND s.email_confirmed_at IS NOT NULL
    AND alert_email_due(s.alert_frequency, s.last_alert_email_at, p_now)
  GROUP BY s.id
  ORDER BY min(a.created_at)
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 100), 1000));
$$;

COMMENT ON FUNCTION alert_outbox(timestamptz, integer) IS
  'service_role and owner. Alert emails due now: one row per confirmed subscriber with the pending alerts on public listings. Read-only.';

-- After an email went out: the alerts become sent and the subscriber's clock moves.
CREATE OR REPLACE FUNCTION mark_alerts_sent(p_alert_ids uuid[], p_sent_at timestamptz DEFAULT now())
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  WITH sent AS (
    UPDATE alerts
    SET status = 'sent', sent_at = p_sent_at, last_error = NULL
    WHERE id = ANY (COALESCE(p_alert_ids, '{}'::uuid[])) AND status = 'pending'
    RETURNING subscriber_id
  ), touched AS (
    UPDATE subscribers s
    SET last_alert_email_at = GREATEST(COALESCE(s.last_alert_email_at, p_sent_at), p_sent_at)
    WHERE s.id IN (SELECT subscriber_id FROM sent)
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM sent;
  RETURN v_count;
END;
$$;

COMMENT ON FUNCTION mark_alerts_sent(uuid[], timestamptz) IS
  'service_role and owner. Marks pending alerts sent and records the send time on their subscribers. Returns how many alerts changed.';

-- A send that did not go out. After 3 attempts the alert stops being retried.
CREATE OR REPLACE FUNCTION mark_alerts_failed(p_alert_ids uuid[], p_error text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE alerts
  SET
    attempts = attempts + 1,
    last_error = left(COALESCE(NULLIF(btrim(p_error), ''), 'unknown'), 500),
    status = CASE WHEN attempts + 1 >= 3 THEN 'failed'::alert_status ELSE 'pending'::alert_status END
  WHERE id = ANY (COALESCE(p_alert_ids, '{}'::uuid[])) AND status = 'pending';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

COMMENT ON FUNCTION mark_alerts_failed(uuid[], text) IS
  'service_role and owner. Records a failed send; the third failure marks the alert failed.';

-- Subscribers who still need a confirmation email: signed up in the last 30
-- days, not confirmed, and not sent a token in the last 24 hours. Read-only;
-- issue_subscriber_confirmation (020) issues the token.
CREATE OR REPLACE FUNCTION confirmation_outbox(p_now timestamptz DEFAULT now(), p_limit integer DEFAULT 100)
RETURNS TABLE (subscriber_id uuid, email text, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id, s.email, s.name
  FROM subscribers s
  WHERE s.subscription_status = 'active'
    AND s.email_confirmed_at IS NULL
    AND COALESCE(s.consented_at, s.signed_up_at) > p_now - interval '30 days'
    AND (s.confirmation_sent_at IS NULL OR s.confirmation_sent_at <= p_now - interval '24 hours')
  ORDER BY s.signed_up_at
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 100), 1000));
$$;

COMMENT ON FUNCTION confirmation_outbox(timestamptz, integer) IS
  'service_role and owner. Unconfirmed subscribers from the last 30 days who may get a confirmation email now. Read-only.';

REVOKE ALL ON FUNCTION subscribe_to_alerts(text, uuid[], text, text, property_type, numeric, numeric, alert_frequency) FROM PUBLIC;
REVOKE ALL ON FUNCTION alert_outbox(timestamptz, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION mark_alerts_sent(uuid[], timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION mark_alerts_failed(uuid[], text) FROM PUBLIC;
REVOKE ALL ON FUNCTION confirmation_outbox(timestamptz, integer) FROM PUBLIC;

DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION subscribe_to_alerts(text, uuid[], text, text, property_type, numeric, numeric, alert_frequency) TO %I',
        role_name
      );
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION alert_outbox(timestamptz, integer) TO service_role;
    GRANT EXECUTE ON FUNCTION mark_alerts_sent(uuid[], timestamptz) TO service_role;
    GRANT EXECUTE ON FUNCTION mark_alerts_failed(uuid[], text) TO service_role;
    GRANT EXECUTE ON FUNCTION confirmation_outbox(timestamptz, integer) TO service_role;
  END IF;
END $$;
