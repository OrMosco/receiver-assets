-- Remove demo rows inserted by db/dev/seed.sql.
-- 010 is reserved for a separate change. This file is 011 on purpose.
--
-- npm run migrate applies this file inside one transaction and then records it
-- in schema_migrations. Do not add BEGIN/COMMIT here: an inner COMMIT would
-- commit before that insert. The DO block is one statement, so running this
-- file on its own (SQL editor or psql) is also a single transaction.
--
-- Idempotent. A second run deletes nothing.
-- Rows are chosen by the fixed seed UUIDs and a seed marker, so a seed id that
-- was edited into a real listing (real firm, real email, real document) is kept.
-- Markers: lawyer/receiver email ending in .example, subscriber email
-- @example.com, document URL on https://example.com/, or the two demo law firms.
--
-- properties rejects DELETE via properties_prevent_delete. The block turns that
-- trigger off only while the seed rows are removed. The change is transactional:
-- a failure rolls the DISABLE back with the rest of the statement.
--
-- Areas stay. They are the city and neighborhood catalog (תל אביב-יפו,
-- פלורנטין, ירושלים, חיפה, באר שבע), not fake firms. Listings and preferences
-- reference them with ON DELETE RESTRICT.
--
-- Seed subscribers are removed with the listings. Their preferences match real
-- cities, so leaving michal@example.com would alert a demo inbox when a real
-- Tel Aviv apartment becomes active. Alerts on the demo listings are removed
-- first because alerts.property_id is ON DELETE RESTRICT.
-- A demo receiver is removed only when no remaining property points at it.

DO $cleanup$
DECLARE
  seed_property_ids uuid[] := ARRAY[
    '50000000-0000-4000-8000-000000000001',
    '50000000-0000-4000-8000-000000000002',
    '50000000-0000-4000-8000-000000000003',
    '50000000-0000-4000-8000-000000000004'
  ]::uuid[];
  seed_receiver_ids uuid[] := ARRAY[
    '20000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000002'
  ]::uuid[];
  seed_subscriber_ids uuid[] := ARRAY[
    '30000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000002',
    '30000000-0000-4000-8000-000000000003'
  ]::uuid[];
  doomed_properties uuid[];
  doomed_subscribers uuid[];
  skipped_properties uuid[];
  skipped_receivers uuid[];
  removed_alerts integer := 0;
  removed_properties integer := 0;
  removed_preferences integer := 0;
  removed_subscribers integer := 0;
  removed_receivers integer := 0;
BEGIN
  SELECT COALESCE(array_agg(p.id), ARRAY[]::uuid[])
  INTO doomed_properties
  FROM properties p
  WHERE p.id = ANY (seed_property_ids)
    AND (
      COALESCE(p.lawyer_email, '') ILIKE '%.example'
      OR COALESCE(p.document_url, '') ILIKE 'https://example.com/%'
      OR p.law_firm IN ($$לוי, חדד ושות'$$, $$חדד ושות'$$)
    );

  SELECT COALESCE(array_agg(s.id), ARRAY[]::uuid[])
  INTO doomed_subscribers
  FROM subscribers s
  WHERE s.id = ANY (seed_subscriber_ids)
    AND s.email ILIKE '%@example.com';

  SELECT COALESCE(array_agg(p.id), ARRAY[]::uuid[])
  INTO skipped_properties
  FROM properties p
  WHERE p.id = ANY (seed_property_ids)
    AND NOT (p.id = ANY (doomed_properties));

  DELETE FROM alerts
  WHERE property_id = ANY (doomed_properties)
     OR subscriber_id = ANY (doomed_subscribers);
  GET DIAGNOSTICS removed_alerts = ROW_COUNT;

  ALTER TABLE properties DISABLE TRIGGER properties_prevent_delete;
  DELETE FROM properties
  WHERE id = ANY (doomed_properties);
  GET DIAGNOSTICS removed_properties = ROW_COUNT;
  ALTER TABLE properties ENABLE TRIGGER properties_prevent_delete;

  DELETE FROM subscriber_preferences
  WHERE subscriber_id = ANY (doomed_subscribers);
  GET DIAGNOSTICS removed_preferences = ROW_COUNT;

  DELETE FROM subscribers
  WHERE id = ANY (doomed_subscribers);
  GET DIAGNOSTICS removed_subscribers = ROW_COUNT;

  DELETE FROM receivers r
  WHERE r.id = ANY (seed_receiver_ids)
    AND r.email ILIKE '%.example'
    AND NOT EXISTS (
      SELECT 1
      FROM properties p
      WHERE p.receiver_id = r.id
    );
  GET DIAGNOSTICS removed_receivers = ROW_COUNT;

  SELECT COALESCE(array_agg(r.id), ARRAY[]::uuid[])
  INTO skipped_receivers
  FROM receivers r
  WHERE r.id = ANY (seed_receiver_ids);

  RAISE NOTICE
    'seed cleanup removed alerts %, properties %, preferences %, subscribers %, receivers %',
    removed_alerts,
    removed_properties,
    removed_preferences,
    removed_subscribers,
    removed_receivers;

  IF array_length(skipped_properties, 1) IS NOT NULL THEN
    RAISE NOTICE
      'seed cleanup left property ids that no longer match a seed marker: %',
      skipped_properties;
  END IF;

  IF array_length(skipped_receivers, 1) IS NOT NULL THEN
    RAISE NOTICE
      'seed cleanup left receiver ids (email changed, or a listing still references them): %',
      skipped_receivers;
  END IF;
END
$cleanup$;
