-- Close the sender functions from 020 and 022 to the API roles.
--
-- Supabase's default privileges grant EXECUTE on every new function in public
-- directly to anon and authenticated. 020 and 022 revoked EXECUTE from PUBLIC
-- only, which does not remove those direct grants, so on the hosted database
-- anon could call the outbox and token functions. Found on 12/11/2026 right
-- after 020-022 were applied, with 0 subscribers, so nothing was exposed.
--
-- These functions are for the sender only (service_role and the owner).
-- The website's functions (subscribe_to_alerts, confirm_subscription,
-- unsubscribe_alerts, track_site_event) stay granted to anon.

DO $$
DECLARE
  role_name text;
  fn text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      FOREACH fn IN ARRAY ARRAY[
        'issue_subscriber_confirmation(uuid)',
        'alert_outbox(timestamptz, integer)',
        'confirmation_outbox(timestamptz, integer)',
        'mark_alerts_sent(uuid[], timestamptz)',
        'mark_alerts_failed(uuid[], text)',
        'alert_email_due(alert_frequency, timestamptz, timestamptz)'
      ]
      LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM %I', fn, role_name);
      END LOOP;
    END IF;
  END LOOP;
END $$;
