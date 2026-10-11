-- Alerts, area matching, and the daily archive job.

CREATE TABLE alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties (id) ON DELETE RESTRICT,
  subscriber_id uuid NOT NULL REFERENCES subscribers (id) ON DELETE CASCADE,
  channel contact_channel NOT NULL,
  status alert_status NOT NULL DEFAULT 'pending',
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alerts_property_subscriber_unique UNIQUE (property_id, subscriber_id)
);

COMMENT ON TABLE alerts IS
  'One alert per property and subscriber. Created when a listing becomes active.';
COMMENT ON COLUMN alerts.channel IS
  'Snapshot of the subscriber preferred_channel at creation time.';

CREATE INDEX alerts_status_idx ON alerts (status);

-- True when this preference should notify the subscriber about the property.
CREATE OR REPLACE FUNCTION preference_matches_property(
  pref subscriber_preferences,
  prop properties
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    (
      pref.area_id IS NULL
      OR pref.area_id = prop.area_id
      OR EXISTS (
        SELECT 1
        FROM areas pref_area
        LEFT JOIN areas prop_area ON prop_area.id = prop.area_id
        WHERE pref_area.id = pref.area_id
          AND pref_area.neighborhood IS NULL
          AND lower(btrim(pref_area.city)) = lower(btrim(COALESCE(prop_area.city, prop.city)))
      )
    )
    AND (
      pref.address IS NULL
      OR normalize_address(pref.address) = prop.normalized_address
    )
    AND (pref.property_type IS NULL OR pref.property_type = prop.property_type)
    AND (pref.min_price IS NULL OR prop.min_price IS NULL OR prop.min_price >= pref.min_price)
    AND (pref.max_price IS NULL OR prop.min_price IS NULL OR prop.min_price <= pref.max_price);
$$;

-- Inserts pending alerts for active subscribers whose preferences match.
-- No-ops unless the property is active and not archived.
-- ON CONFLICT keeps a single alert when the property is activated again.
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
  JOIN subscribers sub ON sub.subscription_status = 'active'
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

CREATE OR REPLACE FUNCTION properties_alert_on_active()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'active'
    AND NOT NEW.is_archived
    AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active')
  THEN
    PERFORM create_alerts_for_property(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER properties_alert_on_active
  AFTER INSERT OR UPDATE OF status ON properties
  FOR EACH ROW
  EXECUTE FUNCTION properties_alert_on_active();

-- Archives listings that have expired (expires_at <= p_now) or are closed.
-- not_relevant listings are archived only once they expire.
-- Already-archived rows are left unchanged. Returns the number of rows archived.
CREATE OR REPLACE FUNCTION archive_expired_properties(p_now timestamptz DEFAULT now())
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  archived_count integer;
BEGIN
  UPDATE properties
  SET
    is_archived = true,
    archived_at = p_now
  WHERE NOT is_archived
    AND (
      expires_at <= p_now
      OR status = 'closed'
    );

  GET DIAGNOSTICS archived_count = ROW_COUNT;
  RETURN archived_count;
END;
$$;

COMMENT ON FUNCTION archive_expired_properties(timestamptz) IS
  'Daily job: soft-archive expired or closed properties. Schedule with npm run archive or pg_cron (see db/schedule_archive_pg_cron.sql).';
