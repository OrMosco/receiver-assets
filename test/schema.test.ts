import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import pg from 'pg';
import { buildOutbox } from '../src/alerts/outbox.ts';
import { archiveExpired } from '../src/archive.ts';
import { LIST_PENDING_SQL, UPDATE_LOCATION_SQL } from '../src/geocode/persist.ts';
import { pgConfig } from '../src/connection.ts';
import { resetPublicSchema } from '../src/database.ts';
import { testDatabaseUrl } from '../src/env.ts';
import { migrate } from '../src/migrate.ts';
import { seed } from '../src/seed.ts';

let url = '';
let pool: pg.Pool;

function pgErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code: unknown }).code);
  }
  return undefined;
}

async function ensureStorageStub(connectionString: string): Promise<void> {
  const client = new pg.Client(pgConfig(connectionString));
  await client.connect();
  try {
    // Hosted Supabase already has storage. This stub lets the bucket SQL run in tests.
    await client.query(`
      DO $$
      BEGIN
        IF to_regclass('storage.buckets') IS NOT NULL THEN
          RETURN;
        END IF;
        CREATE SCHEMA IF NOT EXISTS storage;
        CREATE TABLE storage.buckets (
          id text PRIMARY KEY,
          name text NOT NULL,
          public boolean NOT NULL DEFAULT false
        );
        CREATE TABLE storage.objects (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          bucket_id text NOT NULL,
          name text
        );
        ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      END $$;
    `);
  } finally {
    await client.end();
  }
}

/**
 * Hosted Supabase grants every new table, sequence, and function in public to
 * anon, authenticated, and service_role (ALTER DEFAULT PRIVILEGES). A migration
 * that only revokes from PUBLIC leaves those direct grants in place, which is
 * how 020 and 022 left the sender functions open (fixed in 023). The test
 * database gets the same defaults, so the grant checks below see what the
 * hosted database sees.
 */
async function ensureSupabaseDefaultPrivileges(connectionString: string): Promise<void> {
  const client = new pg.Client(pgConfig(connectionString));
  await client.connect();
  try {
    await client.query(`
      DO $$
      DECLARE
        role_name text;
      BEGIN
        FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role']
        LOOP
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT', role_name);
          END IF;
        END LOOP;
      END $$;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
    `);
  } finally {
    await client.end();
  }
}

async function withRole<T>(
  role: 'anon' | 'authenticated' | 'service_role',
  run: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role })]);
    await client.query(`SELECT set_config('request.jwt.claim.role', $1, true)`, [role]);
    await client.query(`SET LOCAL ROLE ${role}`);
    const result = await run(client);
    await client.query('ROLLBACK');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function expectRoleDenied(
  role: 'anon' | 'authenticated' | 'service_role',
  sql: string,
  params: unknown[] = [],
): Promise<void> {
  await withRole(role, async (client) => {
    await expectPgCode(() => client.query(sql, params), '42501');
  });
}

async function expectPgCode(run: () => Promise<unknown>, code: string): Promise<void> {
  try {
    await run();
  } catch (error) {
    assert.equal(pgErrorCode(error), code, error instanceof Error ? error.message : String(error));
    return;
  }
  assert.fail(`expected Postgres error ${code}`);
}

async function one<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T> {
  const result = await pool.query<T>(sql, params);
  assert.equal(result.rowCount, 1);
  return result.rows[0];
}

async function insertArea(city: string, neighborhood: string | null = null): Promise<string> {
  const row = await one<{ id: string }>(
    'INSERT INTO areas (city, neighborhood) VALUES ($1, $2) RETURNING id',
    [city, neighborhood],
  );
  return row.id;
}

async function insertSubscriber(options: {
  name: string;
  email: string;
  channel?: string;
  status?: string;
}): Promise<string> {
  const row = await one<{ id: string }>(
    `INSERT INTO subscribers (name, email, preferred_channel, subscription_status, email_confirmed_at)
     VALUES ($1, $2, $3, $4, now())
     RETURNING id`,
    [options.name, options.email, options.channel ?? 'email', options.status ?? 'active'],
  );
  return row.id;
}

async function insertProperty(options: {
  address?: string;
  city?: string;
  propertyType?: string;
  status?: string;
  areaId?: string | null;
  minPrice?: number | null;
  auctionAt?: string | null;
  scannedAt?: string | null;
  isArchived?: boolean;
  archivedAt?: string | null;
  lawyerEmail?: string;
}): Promise<string> {
  const row = await one<{ id: string }>(
    `INSERT INTO properties (
       lawyer_email, law_firm, address, city, property_type, status, area_id,
       min_price, auction_at, scanned_at, is_archived, archived_at
     ) VALUES (
       $1, 'Example Law', $2, $3, $4, $5, $6,
       $7, $8, COALESCE($9::timestamptz, now()), $10, $11
     )
     RETURNING id`,
    [
      options.lawyerEmail ?? 'lawyer@example.com',
      options.address ?? 'Herzl 1, Tel Aviv',
      options.city ?? 'תל אביב-יפו',
      options.propertyType ?? 'apartment',
      options.status ?? 'new',
      options.areaId ?? null,
      options.minPrice === undefined ? null : options.minPrice,
      options.auctionAt ?? null,
      options.scannedAt ?? null,
      options.isArchived ?? false,
      options.archivedAt ?? null,
    ],
  );
  return row.id;
}

/**
 * Hosted Supabase has auth.users; the bare test database does not. The account
 * tests need it, because request_user_email() trusts only a confirmed email in
 * auth.users. The stub is created after the migrations ran (so 010 and 025 add
 * no foreign keys to it) and dropped afterwards. Only a schema carrying this
 * marker is ever dropped.
 */
const AUTH_STUB_MARKER = 'receiver-assets test stub';

async function dropAuthStub(connectionString: string): Promise<void> {
  const client = new pg.Client(pgConfig(connectionString));
  await client.connect();
  try {
    await client.query(`
      DO $$
      BEGIN
        IF obj_description(to_regnamespace('auth'), 'pg_namespace') = '${AUTH_STUB_MARKER}' THEN
          DROP SCHEMA auth CASCADE;
        END IF;
      END $$;
    `);
  } finally {
    await client.end();
  }
}

before(async () => {
  url = testDatabaseUrl();
  await resetPublicSchema(url);
  // A stub left by an interrupted run would give 010 and 025 foreign keys to it.
  await dropAuthStub(url);
  await ensureStorageStub(url);
  await ensureSupabaseDefaultPrivileges(url);
  const first = await migrate(url);
  assert.deepEqual(first.applied, [
    '001_enums_and_helpers.sql',
    '002_receivers_and_areas.sql',
    '003_properties.sql',
    '004_subscribers.sql',
    '005_alerts_and_jobs.sql',
    '006_rls_public_access.sql',
    '007_property_images.sql',
    '008_lawyer_phone.sql',
    '009_parcel_rooms_and_grants.sql',
    '010_admin_review.sql',
    '011_seed_cleanup.sql',
    '012_property_documents.sql',
    '014_outreach_tracking.sql',
    '015_ad_sources.sql',
    '016_property_location.sql',
    '017_property_photos.sql',
    '018_geocode_cache.sql',
    '019_property_appraisal_facts.sql',
    '020_alert_signups.sql',
    '021_site_events.sql',
    '022_alert_frequency.sql',
    '023_revoke_sender_functions.sql',
    '024_stop_expiry_archive.sql',
    '025_user_accounts.sql',
    '026_regions.sql',
    '027_alert_regions.sql',
  ]);
  const second = await migrate(url);
  assert.deepEqual(second.applied, []);
  assert.equal(second.skipped.length, 26);
  pool = new pg.Pool({
    ...pgConfig(url),
    options: '-c search_path=public',
  });
});

after(async () => {
  await pool?.end();
});

describe('receiver-sale schema', { concurrency: 1 }, () => {
  beforeEach(async () => {
    await pool.query(`
      TRUNCATE alerts, subscriber_preferences, properties, subscribers, receivers, areas
      RESTART IDENTITY CASCADE
    `);
  });

  it('rejects a migration whose file changed after it was applied', async () => {
    const existing = await one<{ checksum: string }>(
      `SELECT checksum FROM schema_migrations WHERE version = '001_enums_and_helpers.sql'`,
    );
    await pool.query(
      `UPDATE schema_migrations SET checksum = 'tampered' WHERE version = '001_enums_and_helpers.sql'`,
    );
    await assert.rejects(() => migrate(url), /modified after being applied/);
    await pool.query(
      `UPDATE schema_migrations SET checksum = $1 WHERE version = '001_enums_and_helpers.sql'`,
      [existing.checksum],
    );
  });

  it('requires firm, address, city, and type, and omits a publication source', async () => {
    const columns = await pool.query<{ column_name: string; is_nullable: string; is_generated: string }>(
      `SELECT column_name, is_nullable, is_generated
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'properties'`,
    );
    const byName = new Map(columns.rows.map((column) => [column.column_name, column]));

    for (const required of ['law_firm', 'address', 'city', 'property_type', 'scanned_at']) {
      assert.equal(byName.get(required)?.is_nullable, 'NO', required);
    }
    assert.equal(byName.get('lawyer_email')?.is_nullable, 'YES');
    assert.equal(byName.get('lawyer_phone')?.is_nullable, 'YES');
    for (const optional of ['gush', 'helka', 'sub_helka', 'rooms']) {
      assert.equal(byName.get(optional)?.is_nullable, 'YES', optional);
    }
    for (const absent of ['source', 'source_url', 'ad_image_url']) {
      assert.equal(byName.has(absent), false, absent);
    }
    assert.equal(byName.get('image_url')?.is_nullable, 'YES');
    assert.equal(byName.get('image_source')?.is_nullable, 'YES');
    assert.equal(byName.get('image_captured_at')?.is_nullable, 'YES');
    assert.equal(byName.get('image_is_illustrative')?.is_nullable, 'NO');
    assert.equal(byName.get('expires_at')?.is_generated, 'ALWAYS');

    await expectPgCode(
      () => pool.query(
        `INSERT INTO properties (law_firm, address, city, property_type)
         VALUES ('Firm', 'Herzl 1', 'חיפה', 'apartment')`,
      ),
      '23514',
    );
  });

  it('accepts a lawyer phone or email, and rejects a listing with neither or a bad email', async () => {
    const phoneOnly = await one<{ lawyer_email: string | null; lawyer_phone: string }>(
      `INSERT INTO properties (lawyer_phone, law_firm, address, city, property_type)
       VALUES ('  054-123-4567  ', 'Phone Law', 'Phone only 1', 'חיפה', 'apartment')
       RETURNING lawyer_email, lawyer_phone`,
    );
    assert.equal(phoneOnly.lawyer_email, null);
    assert.equal(phoneOnly.lawyer_phone, '054-123-4567');

    const parenthetical = await one<{ lawyer_phone: string }>(
      `INSERT INTO properties (lawyer_phone, law_firm, address, city, property_type)
       VALUES ('(03) 555-1234', 'Phone Law', 'Phone only 2', 'חיפה', 'house')
       RETURNING lawyer_phone`,
    );
    assert.equal(parenthetical.lawyer_phone, '(03) 555-1234');

    const emailOnly = await one<{ lawyer_email: string; lawyer_phone: string | null }>(
      `INSERT INTO properties (lawyer_email, law_firm, address, city, property_type)
       VALUES ('dana@levi-law.example', 'Email Law', 'Email only 1', 'חיפה', 'apartment')
       RETURNING lawyer_email, lawyer_phone`,
    );
    assert.equal(emailOnly.lawyer_email, 'dana@levi-law.example');
    assert.equal(emailOnly.lawyer_phone, null);

    const listed = await one<{ lawyer_phone: string; days_left: number; days_to_auction: number | null }>(
      `SELECT lawyer_phone, days_left, days_to_auction
       FROM properties_with_days_left
       WHERE address = 'Phone only 1'`,
    );
    assert.equal(listed.lawyer_phone, '054-123-4567');
    assert.equal(typeof listed.days_left, 'number');
    assert.equal(listed.days_to_auction, null);

    await expectPgCode(
      () => pool.query(
        `INSERT INTO properties (law_firm, address, city, property_type)
         VALUES ('Firm', 'Neither 1', 'חיפה', 'apartment')`,
      ),
      '23514',
    );
    await expectPgCode(
      () => pool.query(
        `INSERT INTO properties (lawyer_email, lawyer_phone, law_firm, address, city, property_type)
         VALUES ('   ', '   ', 'Firm', 'Neither 2', 'חיפה', 'apartment')`,
      ),
      '23514',
    );
    await expectPgCode(
      () => pool.query(
        `INSERT INTO properties (lawyer_email, law_firm, address, city, property_type)
         VALUES ('not-an-email', 'Firm', 'Bad email 1', 'חיפה', 'apartment')`,
      ),
      '23514',
    );
    await expectPgCode(
      () => pool.query(
        `INSERT INTO properties (lawyer_email, lawyer_phone, law_firm, address, city, property_type)
         VALUES ('not-an-email', '054-123-4567', 'Firm', 'Bad email 2', 'חיפה', 'apartment')`,
      ),
      '23514',
    );
    await expectPgCode(
      () => pool.query(
        `INSERT INTO properties (lawyer_phone, law_firm, address, city, property_type)
         VALUES ('call-me', 'Firm', 'Bad phone 1', 'חיפה', 'apartment')`,
      ),
      '23514',
    );
  });

  it('stores parcel numbers and rooms, exposes them on the view, and leaves anon with select only', async () => {
    const columns = await pool.query<{
      column_name: string;
      data_type: string;
      numeric_precision: number | null;
      numeric_scale: number | null;
    }>(
      `SELECT column_name, data_type, numeric_precision, numeric_scale
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'properties'
         AND column_name IN ('gush', 'helka', 'sub_helka', 'rooms')`,
    );
    const byName = new Map(columns.rows.map((column) => [column.column_name, column]));
    for (const name of ['gush', 'helka', 'sub_helka']) {
      assert.equal(byName.get(name)?.data_type, 'integer', name);
    }
    assert.equal(byName.get('rooms')?.data_type, 'numeric');
    assert.equal(byName.get('rooms')?.numeric_precision, 3);
    assert.equal(byName.get('rooms')?.numeric_scale, 1);

    const index = await one<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'properties_gush_helka_idx'`,
    );
    assert.match(index.indexdef, /\(gush, helka\)/);
    assert.match(index.indexdef, /gush IS NOT NULL/);
    assert.match(index.indexdef, /helka IS NOT NULL/);

    const id = await insertProperty({ address: 'Parcel street 1' });
    await pool.query(
      `UPDATE properties
       SET gush = 6214, helka = 22, sub_helka = 5, rooms = 3.5, name = 'keep me'
       WHERE id = $1`,
      [id],
    );
    const listed = await one<{
      gush: number;
      helka: number;
      sub_helka: number;
      rooms: string;
      lawyer_phone: string | null;
      days_left: number;
      days_to_auction: number | null;
    }>(
      `SELECT gush, helka, sub_helka, rooms::text AS rooms, lawyer_phone, days_left, days_to_auction
       FROM properties_with_days_left
       WHERE id = $1`,
      [id],
    );
    assert.equal(listed.gush, 6214);
    assert.equal(listed.helka, 22);
    assert.equal(listed.sub_helka, 5);
    assert.equal(listed.rooms, '3.5');
    assert.equal(listed.lawyer_phone, null);
    assert.equal(typeof listed.days_left, 'number');
    assert.equal(listed.days_to_auction, null);

    const view = await one<{ reloptions: string[] | null }>(
      `SELECT reloptions
       FROM pg_class
       WHERE oid = 'properties_with_days_left'::regclass`,
    );
    assert.ok(view.reloptions?.includes('security_invoker=true'));

    for (const [column, value] of [
      ['gush', 0],
      ['helka', 0],
      ['sub_helka', -1],
      ['rooms', 0],
      ['rooms', 50.1],
    ] as const) {
      await expectPgCode(
        () => pool.query(`UPDATE properties SET ${column} = $1 WHERE id = $2`, [value, id]),
        '23514',
      );
    }
    await pool.query(`UPDATE properties SET rooms = 50 WHERE id = $1`, [id]);

    const fromName = await insertProperty({ address: 'Rooms from name 1' });
    const alreadySet = await insertProperty({ address: 'Rooms already set 1' });
    const outOfRange = await insertProperty({ address: 'Rooms out of range 1' });
    await pool.query(
      `UPDATE properties AS p
       SET name = v.name, rooms = v.rooms
       FROM (VALUES
         ($1::uuid, 'דירת 3.5 חדרים', NULL::numeric),
         ($2::uuid, '5 חדרים', 2::numeric),
         ($3::uuid, '99 חדרים', NULL::numeric)
       ) AS v(id, name, rooms)
       WHERE p.id = v.id`,
      [fromName, alreadySet, outOfRange],
    );
    await pool.query(`
      UPDATE properties
      SET rooms = captured.rooms
      FROM (
        SELECT
          id,
          substring(name FROM '(\\d+(\\.\\d)?) חדרים')::numeric AS rooms
        FROM properties
        WHERE rooms IS NULL
          AND name ~ '(\\d+(\\.\\d)?) חדרים'
      ) AS captured
      WHERE properties.id = captured.id
        AND captured.rooms > 0
        AND captured.rooms <= 50
    `);
    const filled = await one<{ rooms: string }>(
      `SELECT rooms::text AS rooms FROM properties WHERE id = $1`,
      [fromName],
    );
    assert.equal(filled.rooms, '3.5');
    const kept = await one<{ rooms: string }>(
      `SELECT rooms::text AS rooms FROM properties WHERE id = $1`,
      [alreadySet],
    );
    assert.equal(kept.rooms, '2.0');
    const skipped = await one<{ rooms: string | null }>(
      `SELECT rooms::text AS rooms FROM properties WHERE id = $1`,
      [outOfRange],
    );
    assert.equal(skipped.rooms, null);

    const writePrivileges = ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];
    for (const relation of ['properties_with_days_left', 'receivers_public']) {
      const select = await one<{ ok: boolean }>(
        `SELECT has_table_privilege('anon', $1, 'SELECT') AS ok`,
        [`public.${relation}`],
      );
      assert.equal(select.ok, true, `${relation} anon SELECT`);
      for (const privilege of writePrivileges) {
        const allowed = await one<{ ok: boolean }>(
          `SELECT has_table_privilege('anon', $1, $2) AS ok`,
          [`public.${relation}`, privilege],
        );
        assert.equal(allowed.ok, false, `${relation} anon ${privilege}`);
      }
    }

    const authenticatedRead = await one<{ ok: boolean }>(
      `SELECT has_table_privilege('authenticated', 'public.properties_with_days_left', 'SELECT') AS ok`,
    );
    assert.equal(authenticatedRead.ok, true);
    const authenticatedWrite = await one<{ ok: boolean }>(
      `SELECT has_table_privilege('authenticated', 'public.properties_with_days_left', 'INSERT') AS ok`,
    );
    assert.equal(authenticatedWrite.ok, false);
    const authenticatedDirectory = await one<{ ok: boolean }>(
      `SELECT has_table_privilege('authenticated', 'public.receivers_public', 'SELECT') AS ok`,
    );
    assert.equal(authenticatedDirectory.ok, false);
  });

  it('sets expires_at to scanned_at plus 30 days and exposes days_left on a view', async () => {
    const freshId = await insertProperty({ address: 'Fresh 1' });
    const expiredId = await insertProperty({ address: 'Old 1' });
    await pool.query(
      `UPDATE properties SET scanned_at = now() - interval '40 days' WHERE id = $1`,
      [expiredId],
    );

    const fresh = await one<{ scanned_at: Date; expires_at: Date; days_left: number; matches: boolean; exact: boolean }>(
      `SELECT scanned_at, expires_at, days_left,
              days_left = FLOOR(EXTRACT(EPOCH FROM (expires_at - now())) / 86400)::integer AS matches,
              expires_at = ((scanned_at AT TIME ZONE 'UTC') + interval '30 days') AT TIME ZONE 'UTC' AS exact
       FROM properties_with_days_left
       WHERE id = $1`,
      [freshId],
    );
    assert.equal(fresh.exact, true);
    assert.equal(fresh.expires_at.getTime() - fresh.scanned_at.getTime(), 30 * 24 * 60 * 60 * 1000);
    assert.equal(fresh.matches, true);
    assert.ok(fresh.days_left >= 29 && fresh.days_left <= 30);

    const expired = await one<{ days_left: number; matches: boolean }>(
      `SELECT days_left,
              days_left = FLOOR(EXTRACT(EPOCH FROM (expires_at - now())) / 86400)::integer AS matches
       FROM properties_with_days_left
       WHERE id = $1`,
      [expiredId],
    );
    assert.equal(expired.matches, true);
    assert.ok(expired.days_left <= -10);
  });

  it('archives closed properties only, not by expiry', async () => {
    const expired = await insertProperty({ address: 'Expired street 1', status: 'active' });
    const closed = await insertProperty({ address: 'Closed street 2', status: 'closed' });
    const active = await insertProperty({ address: 'Active street 3', status: 'active' });
    const notRelevant = await insertProperty({ address: 'Skip street 4', status: 'not_relevant' });
    const expiredIrrelevant = await insertProperty({ address: 'Old skip 5', status: 'not_relevant' });
    const already = await insertProperty({
      address: 'Already archived 6',
      status: 'closed',
      isArchived: true,
      archivedAt: '2020-01-01T00:00:00Z',
    });

    await pool.query(
      `UPDATE properties SET scanned_at = now() - interval '31 days'
       WHERE id = ANY($1::uuid[])`,
      [[expired, expiredIrrelevant, already]],
    );

    const archived = await archiveExpired(url);
    assert.equal(archived, 1);

    const rows = await pool.query<{ id: string; is_archived: boolean; archived_at: Date | null }>(
      `SELECT id, is_archived, archived_at FROM properties`,
    );
    const byId = new Map(rows.rows.map((row) => [row.id, row]));

    assert.equal(byId.get(closed)?.is_archived, true);
    assert.ok(byId.get(closed)?.archived_at);
    for (const id of [expired, active, notRelevant, expiredIrrelevant]) {
      assert.equal(byId.get(id)?.is_archived, false, id);
      assert.equal(byId.get(id)?.archived_at, null, id);
    }
    assert.equal(byId.get(already)?.archived_at?.toISOString(), '2020-01-01T00:00:00.000Z');
  });

  it('refuses DELETE and keeps the property', async () => {
    const id = await insertProperty({ address: 'Do not delete 9' });
    await expectPgCode(() => pool.query('DELETE FROM properties WHERE id = $1', [id]), '23001');
    await expectPgCode(() => pool.query('DELETE FROM properties'), '23001');
    const remaining = await one<{ id: string }>('SELECT id FROM properties WHERE id = $1', [id]);
    assert.equal(remaining.id, id);
  });

  it('dedupes on normalized address plus the auction date in Asia/Jerusalem', async () => {
    await insertProperty({
      address: 'Herzl 10, Tel Aviv',
      auctionAt: '2026-06-01T22:30:00Z',
    });

    await expectPgCode(
      () => insertProperty({
        address: '  HERZL   10,   tel aviv ',
        auctionAt: '2026-06-02T01:00:00+03',
        propertyType: 'house',
      }),
      '23505',
    );

    const otherNight = await insertProperty({
      address: 'Herzl 10, Tel Aviv',
      auctionAt: '2026-06-01T20:00:00Z',
    });
    const otherPlace = await insertProperty({
      address: 'Herzl 11, Tel Aviv',
      auctionAt: '2026-06-01T22:30:00Z',
    });
    assert.ok(otherNight);
    assert.ok(otherPlace);

    const keys = await pool.query<{ dedup_key: string }>(
      `SELECT dedup_key FROM properties ORDER BY dedup_key`,
    );
    assert.deepEqual(
      keys.rows.map((row) => row.dedup_key),
      ['herzl 10 tel aviv|2026-06-01', 'herzl 10 tel aviv|2026-06-02', 'herzl 11 tel aviv|2026-06-02'],
    );
  });

  it('bumps updated_at on change and does not keep a caller-supplied value', async () => {
    const id = await insertProperty({ address: 'Timestamp street 1' });
    const before = await one<{ created_at: Date }>('SELECT created_at FROM properties WHERE id = $1', [id]);
    await pool.query(
      `UPDATE properties SET name = 'renamed', updated_at = '2000-01-01' WHERE id = $1`,
      [id],
    );
    const afterUpdate = await one<{ name: string; created_at: Date; updated_at: Date }>(
      'SELECT name, created_at, updated_at FROM properties WHERE id = $1',
      [id],
    );
    assert.equal(afterUpdate.name, 'renamed');
    assert.equal(afterUpdate.created_at.getTime(), before.created_at.getTime());
    assert.ok(afterUpdate.updated_at.getTime() > new Date('2020-01-01').getTime());
  });

  it('creates one alert when a property becomes active for each matching subscriber', async () => {
    const telAviv = await insertArea('תל אביב-יפו');
    const florentin = await insertArea('תל אביב-יפו', 'פלורנטין');
    const oldNorth = await insertArea('תל אביב-יפו', 'הצפון הישן');
    const haifa = await insertArea('חיפה');

    const cityBuyer = await insertSubscriber({
      name: 'Michal',
      email: 'michal@example.com',
      channel: 'email',
    });
    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, area_id, property_type, max_price)
       VALUES ($1, $2, 'apartment', 2000000)`,
      [cityBuyer, telAviv],
    );

    const neighborhoodBuyer = await insertSubscriber({
      name: 'Avi',
      email: 'avi@example.com',
      channel: 'sms',
    });
    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, area_id) VALUES ($1, $2)`,
      [neighborhoodBuyer, florentin],
    );

    const paused = await insertSubscriber({
      name: 'Noa',
      email: 'noa@example.com',
      status: 'paused',
    });
    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, area_id) VALUES ($1, $2)`,
      [paused, telAviv],
    );

    const tooLow = await insertSubscriber({ name: 'Low', email: 'low@example.com' });
    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, area_id, max_price) VALUES ($1, $2, 100000)`,
      [tooLow, telAviv],
    );

    const housesOnly = await insertSubscriber({ name: 'Houses', email: 'houses@example.com' });
    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, area_id, property_type) VALUES ($1, $2, 'house')`,
      [housesOnly, telAviv],
    );

    const addressBuyer = await insertSubscriber({
      name: 'Yonatan',
      email: 'yonatan@example.com',
      channel: 'whatsapp',
    });
    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, area_id) VALUES ($1, $2)`,
      [addressBuyer, haifa],
    );
    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, address) VALUES ($1, $2)`,
      [addressBuyer, 'הרצל 15, חיפה'],
    );

    const propertyId = await insertProperty({
      address: 'הרצל 12, פלורנטין',
      city: 'תל אביב-יפו',
      areaId: florentin,
      minPrice: 1450000,
      status: 'new',
    });

    assert.equal((await pool.query('SELECT id FROM alerts')).rowCount, 0);

    await pool.query(`UPDATE properties SET status = 'pending_approval' WHERE id = $1`, [propertyId]);
    assert.equal((await pool.query('SELECT id FROM alerts')).rowCount, 0);

    await pool.query(`UPDATE properties SET status = 'active' WHERE id = $1`, [propertyId]);

    const alerts = await pool.query<{ subscriber_id: string; channel: string; status: string; sent_at: Date | null }>(
      `SELECT subscriber_id, channel, status, sent_at FROM alerts ORDER BY channel`,
    );
    assert.deepEqual(
      alerts.rows.map((row) => row.subscriber_id).sort(),
      [cityBuyer, neighborhoodBuyer].sort(),
    );
    const cityAlert = alerts.rows.find((row) => row.subscriber_id === cityBuyer);
    assert.equal(cityAlert?.channel, 'email');
    assert.equal(cityAlert?.status, 'pending');
    assert.equal(cityAlert?.sent_at, null);

    await pool.query(`UPDATE subscribers SET preferred_channel = 'sms' WHERE id = $1`, [cityBuyer]);
    const unchanged = await one<{ channel: string }>(
      'SELECT channel FROM alerts WHERE subscriber_id = $1',
      [cityBuyer],
    );
    assert.equal(unchanged.channel, 'email');

    await pool.query(`UPDATE properties SET status = 'pending_approval' WHERE id = $1`, [propertyId]);
    await pool.query(`UPDATE properties SET status = 'active' WHERE id = $1`, [propertyId]);
    assert.equal((await pool.query('SELECT id FROM alerts')).rowCount, 2);

    const elsewhere = await insertProperty({
      address: 'דיזנגוף 100',
      city: 'תל אביב-יפו',
      areaId: oldNorth,
      minPrice: 1500000,
      status: 'active',
    });
    const elsewhereAlerts = await pool.query(
      'SELECT subscriber_id FROM alerts WHERE property_id = $1',
      [elsewhere],
    );
    assert.deepEqual(elsewhereAlerts.rows.map((row) => row.subscriber_id), [cityBuyer]);

    const byAddress = await insertProperty({
      address: 'הרצל 15, חיפה',
      city: 'חיפה',
      areaId: haifa,
      propertyType: 'house',
      status: 'active',
    });
    const addressAlerts = await pool.query<{ subscriber_id: string; channel: string }>(
      'SELECT subscriber_id, channel FROM alerts WHERE property_id = $1',
      [byAddress],
    );
    assert.equal(addressAlerts.rowCount, 1);
    assert.equal(addressAlerts.rows[0]?.subscriber_id, addressBuyer);
    assert.equal(addressAlerts.rows[0]?.channel, 'whatsapp');

    const unknownPrice = await insertProperty({
      address: 'אלנבי 3',
      city: 'תל אביב-יפו',
      areaId: telAviv,
      minPrice: null,
      status: 'active',
    });
    const priceAlerts = await pool.query(
      'SELECT subscriber_id FROM alerts WHERE property_id = $1',
      [unknownPrice],
    );
    assert.ok(priceAlerts.rows.some((row) => row.subscriber_id === tooLow));
    assert.ok(priceAlerts.rows.some((row) => row.subscriber_id === cityBuyer));
  });

  it('matches a preference that sets both area and address only when both hit', async () => {
    const haifa = await insertArea('חיפה');
    const buyer = await insertSubscriber({ name: 'Both', email: 'both@example.com' });
    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, area_id, address)
       VALUES ($1, $2, 'הרצל 15, חיפה')`,
      [buyer, haifa],
    );

    const wrongAddress = await insertProperty({
      address: 'הנשיא 40, חיפה',
      city: 'חיפה',
      areaId: haifa,
      status: 'active',
    });
    assert.equal(
      (await pool.query('SELECT id FROM alerts WHERE property_id = $1', [wrongAddress])).rowCount,
      0,
    );

    const both = await insertProperty({
      address: 'הרצל 15, חיפה',
      city: 'חיפה',
      areaId: haifa,
      status: 'active',
    });
    const alerts = await pool.query('SELECT subscriber_id FROM alerts WHERE property_id = $1', [both]);
    assert.deepEqual(alerts.rows.map((row) => row.subscriber_id), [buyer]);
  });

  it('backfills alerts for subscribers added after the property was already active', async () => {
    const haifa = await insertArea('חיפה');
    const propertyId = await insertProperty({
      address: 'הנשיא 40, חיפה',
      city: 'חיפה',
      areaId: haifa,
      propertyType: 'house',
      status: 'active',
    });
    assert.equal((await pool.query('SELECT id FROM alerts')).rowCount, 0);

    const created = await one<{ create_alerts_for_property: number }>(
      'SELECT create_alerts_for_property($1)',
      [propertyId],
    );
    assert.equal(created.create_alerts_for_property, 0);

    const buyer = await insertSubscriber({ name: 'Late', email: 'late@example.com', channel: 'sms' });
    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, area_id, property_type) VALUES ($1, $2, 'house')`,
      [buyer, haifa],
    );

    const backfill = await one<{ create_alerts_for_property: number }>(
      'SELECT create_alerts_for_property($1)',
      [propertyId],
    );
    assert.equal(backfill.create_alerts_for_property, 1);
    const alert = await one<{ subscriber_id: string; channel: string; status: string }>(
      'SELECT subscriber_id, channel, status FROM alerts WHERE property_id = $1',
      [propertyId],
    );
    assert.equal(alert.subscriber_id, buyer);
    assert.equal(alert.channel, 'sms');
    assert.equal(alert.status, 'pending');
  });

  it('loads the seed once and does not duplicate it', async () => {
    await seed(url);
    await seed(url);

    const counts = await one<{
      areas: string;
      receivers: string;
      subscribers: string;
      preferences: string;
      properties: string;
      alerts: string;
    }>(`
      SELECT
        (SELECT count(*) FROM areas) AS areas,
        (SELECT count(*) FROM receivers) AS receivers,
        (SELECT count(*) FROM subscribers) AS subscribers,
        (SELECT count(*) FROM subscriber_preferences) AS preferences,
        (SELECT count(*) FROM properties) AS properties,
        (SELECT count(*) FROM alerts) AS alerts
    `);
    assert.equal(Number(counts.areas), 5);
    assert.equal(Number(counts.receivers), 2);
    assert.equal(Number(counts.subscribers), 3);
    assert.equal(Number(counts.preferences), 4);
    assert.equal(Number(counts.properties), 4);
    assert.equal(Number(counts.alerts), 1);

    const alert = await one<{ email: string; channel: string; status: string; lawyer_email: string; is_archived: boolean }>(`
      SELECT s.email, a.channel, a.status, p.lawyer_email, p.is_archived
      FROM alerts a
      JOIN subscribers s ON s.id = a.subscriber_id
      JOIN properties p ON p.id = a.property_id
    `);
    assert.equal(alert.email, 'michal@example.com');
    assert.equal(alert.channel, 'email');
    assert.equal(alert.status, 'pending');
    assert.equal(alert.lawyer_email, 'dana@levi-law.example');
    assert.equal(alert.is_archived, false);

    const closed = await one<{ is_archived: boolean; status: string }>(
      `SELECT is_archived, status::text AS status
       FROM properties
       WHERE id = '50000000-0000-4000-8000-000000000004'`,
    );
    assert.equal(closed.status, 'closed');
    assert.equal(closed.is_archived, false);
  });

  it('enables row level security and security_invoker on the public property view', async () => {
    const tables = await pool.query<{ relname: string }>(`
      SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
      ORDER BY c.relname
    `);
    assert.deepEqual(tables.rows, []);

    const view = await one<{ reloptions: string[] | null }>(`
      SELECT c.reloptions
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'properties_with_days_left'
    `);
    assert.ok(view.reloptions?.includes('security_invoker=true'));
  });

  it('lets anon read active listings, areas, and receiver names, and not insert signups directly', async () => {
    const areaId = await insertArea('חיפה');
    await pool.query(
      `INSERT INTO receivers (name, law_firm, email, phone)
       VALUES ('Dana Levi', 'Levi Law', 'dana@levi-law.example', '03-1111111')`,
    );
    const activeId = await insertProperty({
      address: 'Public street 1',
      city: 'חיפה',
      areaId,
      status: 'active',
    });
    const pendingId = await insertProperty({
      address: 'Hidden pending 2',
      city: 'חיפה',
      status: 'pending_approval',
    });
    const archivedId = await insertProperty({
      address: 'Hidden archived 3',
      city: 'חיפה',
      status: 'active',
      isArchived: true,
      archivedAt: '2020-01-01T00:00:00Z',
    });

    await pool.query(
      `UPDATE properties SET lawyer_phone = '+972 54 123 4567' WHERE id = $1`,
      [activeId],
    );

    await withRole('anon', async (client) => {
      const session = await client.query<{ user: string; role: string }>(
        `SELECT current_user AS user,
                current_setting('request.jwt.claims', true)::jsonb ->> 'role' AS role`,
      );
      assert.equal(session.rows[0]?.user, 'anon');
      assert.equal(session.rows[0]?.role, 'anon');

      const visible = await client.query<{ id: string; lawyer_email: string; lawyer_phone: string }>(
        'SELECT id, lawyer_email, lawyer_phone FROM properties',
      );
      assert.equal(visible.rows[0]?.lawyer_email, 'lawyer@example.com');
      assert.equal(visible.rows[0]?.lawyer_phone, '+972 54 123 4567');
      assert.deepEqual(visible.rows.map((row) => row.id), [activeId]);

      const hidden = await client.query(
        'SELECT id FROM properties WHERE id = ANY($1::uuid[])',
        [[pendingId, archivedId]],
      );
      assert.equal(hidden.rowCount, 0);

      const listed = await client.query<{ id: string; days_left: number }>(
        'SELECT id, days_left FROM properties_with_days_left',
      );
      assert.equal(listed.rowCount, 1);
      assert.equal(listed.rows[0]?.id, activeId);
      assert.equal(typeof listed.rows[0]?.days_left, 'number');

      const areas = await client.query('SELECT id FROM areas');
      assert.deepEqual(areas.rows.map((row) => row.id), [areaId]);

      const directory = await client.query<{ name: string; law_firm: string }>(
        'SELECT name, law_firm FROM receivers_public',
      );
      assert.deepEqual(directory.rows, [{ name: 'Dana Levi', law_firm: 'Levi Law' }]);
      const directoryColumns = await client.query<{ column_name: string }>(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'receivers_public'`,
      );
      const directoryNames = directoryColumns.rows.map((row) => row.column_name);
      assert.equal(directoryNames.includes('phone'), false);
      assert.equal(directoryNames.includes('email'), false);

      const named = await client.query<{ name: string }>(
        'SELECT name FROM receivers',
      );
      assert.equal(named.rows[0]?.name, 'Dana Levi');
    });

    await withRole('service_role', async (client) => {
      const listings = await client.query('SELECT id FROM properties');
      assert.equal(listings.rowCount, 3);
      const contact = await client.query<{ email: string; phone: string }>(
        'SELECT email, phone FROM receivers',
      );
      assert.equal(contact.rows[0]?.email, 'dana@levi-law.example');
      assert.equal(contact.rows[0]?.phone, '03-1111111');
    });

    await expectRoleDenied('anon', 'SELECT email, phone FROM receivers');
    await expectRoleDenied('anon', 'SELECT * FROM subscribers');
    await expectRoleDenied('anon', 'SELECT * FROM subscriber_preferences');
    await expectRoleDenied('anon', 'UPDATE subscribers SET name = $1', ['nope']);
    await expectRoleDenied('anon', 'DELETE FROM subscriber_preferences');
    await expectRoleDenied(
      'anon',
      `INSERT INTO properties (lawyer_email, law_firm, address, city, property_type)
       VALUES ('a@b.co', 'Firm', 'Secret 9', 'חיפה', 'apartment')`,
    );

    // Signup goes through subscribe_to_alerts (020), not a direct insert.
    await expectRoleDenied(
      'anon',
      `INSERT INTO subscribers (name, email) VALUES ('Michal', 'michal-rls@example.com')`,
    );
    await expectRoleDenied(
      'anon',
      `INSERT INTO subscriber_preferences (subscriber_id, area_id) VALUES (gen_random_uuid(), $1)`,
      [areaId],
    );
  });

  it('hides alerts and schema_migrations from anon and leaves them open to service_role', async () => {
    const propertyId = await insertProperty({ address: 'Alert street 1', status: 'active' });
    await pool.query(
      `INSERT INTO subscribers (id, name, email)
       VALUES ('30000000-0000-4000-8000-000000000088', 'Noa', 'noa-rls@example.com')`,
    );
    await pool.query(
      `INSERT INTO alerts (property_id, subscriber_id, channel)
       VALUES ($1, '30000000-0000-4000-8000-000000000088', 'email')`,
      [propertyId],
    );
    await insertProperty({ address: 'Draft street 2', status: 'new' });

    await expectRoleDenied('anon', 'SELECT id FROM alerts');
    await expectRoleDenied(
      'anon',
      `INSERT INTO alerts (property_id, subscriber_id, channel)
       VALUES ($1, '30000000-0000-4000-8000-000000000088', 'sms')`,
      [propertyId],
    );
    await expectRoleDenied('anon', 'SELECT version FROM schema_migrations');

    await withRole('service_role', async (client) => {
      const session = await client.query<{ user: string; role: string }>(
        `SELECT current_user AS user,
                current_setting('request.jwt.claims', true)::jsonb ->> 'role' AS role`,
      );
      assert.equal(session.rows[0]?.user, 'service_role');
      assert.equal(session.rows[0]?.role, 'service_role');

      const alerts = await client.query('SELECT id FROM alerts');
      assert.equal(alerts.rowCount, 1);
      const properties = await client.query('SELECT id FROM properties');
      assert.equal(properties.rowCount, 2);
      const versions = await client.query('SELECT version FROM schema_migrations');
      assert.ok((versions.rowCount ?? 0) >= 9);
    });
  });

  it('stores a real photograph and days until auction, separate from record expiry', async () => {
    const illustrativeId = await insertProperty({
      address: 'Photo street 1',
      status: 'active',
    });
    await pool.query(
      `UPDATE properties
       SET image_url = 'https://example.com/property-images/photo-1.jpg',
           image_source = 'street_view',
           image_is_illustrative = true,
           image_captured_at = '2024-05-12',
           auction_at = now() + interval '10 days'
       WHERE id = $1`,
      [illustrativeId],
    );
    const plainId = await insertProperty({ address: 'No photo street 2', status: 'active' });
    const hiddenId = await insertProperty({ address: 'Hidden photo street 3', status: 'new' });
    await pool.query(
      `UPDATE properties
       SET image_url = 'https://example.com/property-images/hidden.jpg',
           image_source = 'aerial'
       WHERE id = $1`,
      [hiddenId],
    );

    const labels = await pool.query<{ enumlabel: string }>(`
      SELECT e.enumlabel
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'image_source'
      ORDER BY e.enumsortorder
    `);
    assert.deepEqual(labels.rows.map((row) => row.enumlabel), [
      'street_view',
      'aerial',
      'area_photo',
      'uploaded',
    ]);

    const comment = await one<{ description: string }>(`
      SELECT col_description('properties'::regclass, attnum) AS description
      FROM pg_attribute
      WHERE attrelid = 'properties'::regclass AND attname = 'image_source'
    `);
    assert.match(comment.description, /AI-generated images are not allowed/i);

    const plain = await one<{ image_is_illustrative: boolean; days_to_auction: number | null }>(
      `SELECT image_is_illustrative, days_to_auction
       FROM properties_with_days_left
       WHERE id = $1`,
      [plainId],
    );
    assert.equal(plain.image_is_illustrative, false);
    assert.equal(plain.days_to_auction, null);

    const photo = await one<{
      image_url: string;
      image_source: string;
      image_is_illustrative: boolean;
      captured: boolean;
      days_left: number;
      days_to_auction: number;
      left_matches: boolean;
      auction_matches: boolean;
    }>(
      `SELECT image_url, image_source::text AS image_source, image_is_illustrative,
              image_captured_at = DATE '2024-05-12' AS captured,
              days_left, days_to_auction,
              days_left = FLOOR(EXTRACT(EPOCH FROM (expires_at - now())) / 86400)::integer AS left_matches,
              days_to_auction = FLOOR(EXTRACT(EPOCH FROM (auction_at - now())) / 86400)::integer AS auction_matches
       FROM properties_with_days_left
       WHERE id = $1`,
      [illustrativeId],
    );
    assert.equal(photo.image_url, 'https://example.com/property-images/photo-1.jpg');
    assert.equal(photo.image_source, 'street_view');
    assert.equal(photo.image_is_illustrative, true);
    assert.equal(photo.captured, true);
    assert.equal(photo.left_matches, true);
    assert.equal(photo.auction_matches, true);
    assert.ok(photo.days_left >= 29 && photo.days_left <= 30);
    assert.ok(photo.days_to_auction >= 9 && photo.days_to_auction <= 10);
    assert.notEqual(photo.days_left, photo.days_to_auction);

    await expectPgCode(
      () => pool.query(
        `UPDATE properties SET image_source = 'ai_generated' WHERE id = $1`,
        [plainId],
      ),
      '22P02',
    );

    await withRole('anon', async (client) => {
      const visible = await client.query<{
        image_url: string;
        image_source: string;
        image_is_illustrative: boolean;
        days_to_auction: number;
      }>(
        `SELECT image_url, image_source::text AS image_source, image_is_illustrative, days_to_auction
         FROM properties_with_days_left
         WHERE id = $1`,
        [illustrativeId],
      );
      assert.equal(visible.rowCount, 1);
      assert.equal(visible.rows[0]?.image_is_illustrative, true);
      assert.equal(visible.rows[0]?.image_source, 'street_view');
      assert.equal(typeof visible.rows[0]?.days_to_auction, 'number');

      const hidden = await client.query(
        'SELECT image_url FROM properties WHERE id = $1',
        [hiddenId],
      );
      assert.equal(hidden.rowCount, 0);
    });

    const bucket = await one<{ id: string; public: boolean }>(
      `SELECT id, public FROM storage.buckets WHERE id = 'property-images'`,
    );
    assert.equal(bucket.public, true);

    const policies = await pool.query<{ policyname: string; cmd: string; roles: string[] | string }>(`
      SELECT policyname, cmd, roles
      FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname LIKE 'property_images_%'
      ORDER BY policyname
    `);
    const byName = new Map(policies.rows.map((row) => [row.policyname, row]));
    const read = byName.get('property_images_public_read');
    const write = byName.get('property_images_service_write');
    assert.equal(read?.cmd, 'SELECT');
    assert.match(String(read?.roles), /anon/);
    assert.equal(write?.cmd, 'ALL');
    assert.match(String(write?.roles), /service_role/);
    assert.equal(
      policies.rows.some((row) => row.cmd !== 'SELECT' && String(row.roles).includes('anon')),
      false,
    );
  });

  it('keeps property documents private until an approved file is on a public listing', async () => {
    const sha = (digit: string) => digit.repeat(64);
    const pathFor = (propertyId: string, digest: string, fileName: string) =>
      `properties/${propertyId}/${digest}-${fileName}`;

    const activeId = await insertProperty({ address: 'Docs public 1', status: 'active' });
    const pendingId = await insertProperty({ address: 'Docs pending 2', status: 'new' });
    const archivedId = await insertProperty({
      address: 'Docs archived 3',
      status: 'active',
      isArchived: true,
      archivedAt: '2020-01-01T00:00:00Z',
    });
    const otherId = await insertProperty({ address: 'Docs other 4', status: 'active' });

    const draft = await one<{ id: string }>(
      `INSERT INTO property_documents (
         property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256,
         source_email_from, source_email_subject, source_message_id
       ) VALUES (
         $1, 'other', 'draft.pdf', $2, 'application/pdf', 10, $3,
         'hidden-draft@example.com', 'secret subject', '<draft@example.com>'
       ) RETURNING id`,
      [activeId, pathFor(activeId, sha('a'), 'draft.pdf'), sha('a')],
    );
    const pendingDoc = await one<{ id: string }>(
      `INSERT INTO property_documents (
         property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256,
         approved_for_publish, approved_at, approved_by
       ) VALUES (
         $1, 'floor_plan', 'pending.pdf', $2, 'application/pdf', 11, $3,
         true, now(), '00000000-0000-4000-8000-0000000000aa'
       ) RETURNING id`,
      [pendingId, pathFor(pendingId, sha('b'), 'pending.pdf'), sha('b')],
    );
    const archivedDoc = await one<{ id: string }>(
      `INSERT INTO property_documents (
         property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256,
         approved_for_publish, approved_at, approved_by
       ) VALUES (
         $1, 'registry_extract', 'archived.pdf', $2, 'application/pdf', 12, $3,
         true, now(), '00000000-0000-4000-8000-0000000000aa'
       ) RETURNING id`,
      [archivedId, pathFor(archivedId, sha('c'), 'archived.pdf'), sha('c')],
    );
    const published = await one<{ id: string }>(
      `INSERT INTO property_documents (
         property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256,
         source_email_from, law_firm, document_date,
         approved_for_publish, approved_at, approved_by
       ) VALUES (
         $1, 'appraisal', 'public.pdf', $2, 'application/pdf', 13, $3,
         'hidden-public@example.com', 'Public Firm', DATE '2026-03-01',
         true, now(), '00000000-0000-4000-8000-0000000000aa'
       ) RETURNING id`,
      [activeId, pathFor(activeId, sha('d'), 'public.pdf'), sha('d')],
    );

    const viewColumns = await pool.query<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'property_documents_public'
       ORDER BY column_name`,
    );
    assert.deepEqual(
      viewColumns.rows.map((row) => row.column_name),
      [
        'approved_at',
        'approved_for_publish',
        'created_at',
        'doc_type',
        'document_date',
        'file_name',
        'id',
        'law_firm',
        'mime_type',
        'property_id',
        'received_at',
        'size_bytes',
      ],
    );

    const view = await one<{ reloptions: string[] | null }>(
      `SELECT reloptions FROM pg_class WHERE oid = 'public.property_documents_public'::regclass`,
    );
    assert.ok(view.reloptions?.includes('security_barrier=true'));
    assert.equal(view.reloptions?.includes('security_invoker=true'), false);

    const index = await one<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = 'property_documents_property_id_idx'`,
    );
    assert.match(index.indexdef, /\(property_id\)/);

    for (const [role, privilege, relation, expected] of [
      ['anon', 'SELECT', 'property_documents', false],
      ['anon', 'INSERT', 'property_documents', false],
      ['anon', 'UPDATE', 'property_documents', false],
      ['anon', 'DELETE', 'property_documents', false],
      ['anon', 'SELECT', 'property_documents_public', true],
      ['anon', 'INSERT', 'property_documents_public', false],
      ['service_role', 'INSERT', 'property_documents', true],
      ['service_role', 'SELECT', 'property_documents', true],
      ['authenticated', 'INSERT', 'property_documents', true],
      ['authenticated', 'SELECT', 'property_documents_public', true],
    ] as const) {
      const allowed = await one<{ ok: boolean }>(
        `SELECT has_table_privilege($1, $2, $3) AS ok`,
        [role, `public.${relation}`, privilege],
      );
      assert.equal(allowed.ok, expected, `${role} ${privilege} ${relation}`);
    }

    const anonExecute = await one<{ ok: boolean }>(
      `SELECT has_function_privilege('anon', 'public.property_document_publishable_path(uuid)', 'EXECUTE') AS ok`,
    );
    assert.equal(anonExecute.ok, false);
    const serviceExecute = await one<{ ok: boolean }>(
      `SELECT has_function_privilege(
         'service_role', 'public.property_document_publishable_path(uuid)', 'EXECUTE'
       ) AS ok`,
    );
    assert.equal(serviceExecute.ok, true);

    const audit = await one<{ action: string; payload: { extracted_text?: string; extracted_text_present: boolean; source_email_from: string; storage_path: string } }>(
      `SELECT action, new AS payload
       FROM audit_log
       WHERE table_name = 'property_documents' AND row_id = $1`,
      [published.id],
    );
    assert.equal(audit.action, 'insert');
    assert.equal(audit.payload.extracted_text, undefined);
    assert.equal(audit.payload.extracted_text_present, false);
    assert.equal(audit.payload.source_email_from, 'hidden-public@example.com');
    assert.equal(audit.payload.storage_path, pathFor(activeId, sha('d'), 'public.pdf'));

    await withRole('anon', async (client) => {
      const listed = await client.query<{ id: string; file_name: string; law_firm: string; doc_type: string }>(
        `SELECT id, file_name, law_firm, doc_type FROM property_documents_public`,
      );
      assert.deepEqual(listed.rows, [
        { id: published.id, file_name: 'public.pdf', law_firm: 'Public Firm', doc_type: 'appraisal' },
      ]);
    });
    await expectRoleDenied('anon', 'SELECT id FROM property_documents');
    await expectRoleDenied(
      'anon',
      `INSERT INTO property_documents (
         property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256
       ) VALUES ($1, 'other', 'nope.pdf', $2, 'application/pdf', 1, $3)`,
      [activeId, pathFor(activeId, sha('e'), 'nope.pdf'), sha('e')],
    );
    await expectRoleDenied('anon', 'SELECT property_document_publishable_path($1)', [published.id]);

    await withRole('service_role', async (client) => {
      const all = await client.query('SELECT id FROM property_documents');
      assert.equal(all.rowCount, 4);
      const visible = await client.query<{ path: string | null }>(
        'SELECT property_document_publishable_path($1) AS path',
        [published.id],
      );
      assert.equal(visible.rows[0]?.path, pathFor(activeId, sha('d'), 'public.pdf'));
      const hidden = await client.query<{ path: string | null }>(
        'SELECT property_document_publishable_path($1) AS path',
        [draft.id],
      );
      assert.equal(hidden.rows[0]?.path, null);
      const pendingPath = await client.query<{ path: string | null }>(
        'SELECT property_document_publishable_path($1) AS path',
        [pendingDoc.id],
      );
      assert.equal(pendingPath.rows[0]?.path, null);
      const archivedPath = await client.query<{ path: string | null }>(
        'SELECT property_document_publishable_path($1) AS path',
        [archivedDoc.id],
      );
      assert.equal(archivedPath.rows[0]?.path, null);
    });

    await expectPgCode(
      () => pool.query(
        `INSERT INTO property_documents (
           property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256
         ) VALUES ($1, 'generated', 'bad.pdf', $2, 'application/pdf', 10, $3)`,
        [otherId, pathFor(otherId, sha('1'), 'bad.pdf'), sha('1')],
      ),
      '23514',
    );
    await expectPgCode(
      () => pool.query(
        `INSERT INTO property_documents (
           property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256
         ) VALUES ($1, 'other', 'bad.pdf', $2, 'application/pdf', 10, $3)`,
        [activeId, `secrets/${sha('2')}.pdf`, sha('2')],
      ),
      '23514',
    );
    await expectPgCode(
      () => pool.query(
        `INSERT INTO property_documents (
           property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256,
           approved_for_publish
         ) VALUES ($1, 'other', 'bad.pdf', $2, 'application/pdf', 10, $3, true)`,
        [otherId, pathFor(otherId, sha('3'), 'bad.pdf'), sha('3')],
      ),
      '23514',
    );
    await expectPgCode(
      () => pool.query(
        `INSERT INTO property_documents (
           property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256
         ) VALUES ($1, 'other', 'again.pdf', $2, 'application/pdf', 10, $3)`,
        [activeId, pathFor(activeId, sha('d'), 'again.pdf'), sha('d')],
      ),
      '23505',
    );
    const copied = await one<{ id: string }>(
      `INSERT INTO property_documents (
         property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256
       ) VALUES ($1, 'other', 'same-hash.pdf', $2, 'application/pdf', 10, $3)
       RETURNING id`,
      [otherId, pathFor(otherId, sha('d'), 'same-hash.pdf'), sha('d')],
    );
    assert.ok(copied.id);

    const bucket = await one<{ id: string; public: boolean }>(
      `SELECT id, public FROM storage.buckets WHERE id = 'property-documents'`,
    );
    assert.equal(bucket.public, false);

    const storagePolicies = await pool.query<{ policyname: string; cmd: string; roles: string[] | string; qual: string | null }>(`
      SELECT policyname, cmd, roles, qual
      FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname LIKE 'property_documents_%'
      ORDER BY policyname
    `);
    assert.equal(storagePolicies.rows.some((row) => String(row.roles).includes('anon')), false);
    const storageByName = new Map(storagePolicies.rows.map((row) => [row.policyname, row]));
    assert.equal(storageByName.get('property_documents_service_all')?.cmd, 'ALL');
    assert.match(String(storageByName.get('property_documents_service_all')?.roles), /service_role/);
    assert.match(storageByName.get('property_documents_service_all')?.qual ?? '', /property-documents/);
    assert.equal(storageByName.get('property_documents_admin_all')?.cmd, 'ALL');
    assert.match(String(storageByName.get('property_documents_admin_all')?.roles), /authenticated/);
    assert.match(storageByName.get('property_documents_admin_all')?.qual ?? '', /is_admin/);

    const tablePolicies = await pool.query<{ policyname: string; cmd: string; roles: string[] | string; qual: string | null }>(`
      SELECT policyname, cmd, roles, qual
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'property_documents'
      ORDER BY policyname
    `);
    const tableByName = new Map(tablePolicies.rows.map((row) => [row.policyname, row]));
    assert.equal(tableByName.get('property_documents_anon_select')?.cmd, 'SELECT');
    assert.match(String(tableByName.get('property_documents_anon_select')?.roles), /anon/);
    assert.match(tableByName.get('property_documents_anon_select')?.qual ?? '', /approved_for_publish/);
    assert.match(tableByName.get('property_documents_admin_all')?.qual ?? '', /is_admin/);
    assert.equal(tableByName.get('property_documents_service_all')?.cmd, 'ALL');
    assert.equal(
      tablePolicies.rows.some((row) => row.cmd !== 'SELECT' && String(row.roles).includes('anon')),
      false,
    );
  });

  it('tracks lawyer outreach internally and still lets anon read the public listing', async () => {
    const outreachColumns = [
      'outreach_status',
      'outreach_sent_at',
      'outreach_replied_at',
      'outreach_reply_has_documents',
      'outreach_reply_summary',
      'outreach_reply_count',
      'not_receivership',
    ];
    const id = await insertProperty({ address: 'Outreach street 1', status: 'active' });
    const defaults = await one<{
      outreach_status: string;
      outreach_sent_at: Date | null;
      outreach_replied_at: Date | null;
      outreach_reply_has_documents: boolean;
      outreach_reply_summary: string | null;
      outreach_reply_count: number;
      not_receivership: boolean;
    }>(
      `SELECT outreach_status, outreach_sent_at, outreach_replied_at,
              outreach_reply_has_documents, outreach_reply_summary,
              outreach_reply_count, not_receivership
       FROM properties WHERE id = $1`,
      [id],
    );
    assert.equal(defaults.outreach_status, 'not_sent');
    assert.equal(defaults.outreach_sent_at, null);
    assert.equal(defaults.outreach_replied_at, null);
    assert.equal(defaults.outreach_reply_has_documents, false);
    assert.equal(defaults.outreach_reply_summary, null);
    assert.equal(defaults.outreach_reply_count, 0);
    assert.equal(defaults.not_receivership, false);

    await expectPgCode(
      () => pool.query(`UPDATE properties SET outreach_status = 'opened' WHERE id = $1`, [id]),
      '23514',
    );

    const viewColumns = await pool.query<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'properties_with_days_left'
         AND column_name = ANY($1::text[])`,
      [outreachColumns],
    );
    assert.deepEqual(viewColumns.rows, []);

    for (const column of outreachColumns) {
      for (const role of ['anon', 'authenticated'] as const) {
        const allowed = await one<{ ok: boolean }>(
          `SELECT has_column_privilege($1, 'public.properties', $2, 'SELECT') AS ok`,
          [role, column],
        );
        assert.equal(allowed.ok, false, `${role} select ${column}`);
      }
      const service = await one<{ read: boolean; write: boolean }>(
        `SELECT has_column_privilege('service_role', 'public.properties', $1, 'SELECT') AS read,
                has_column_privilege('service_role', 'public.properties', $1, 'UPDATE') AS write`,
        [column],
      );
      assert.equal(service.read, true, column);
      assert.equal(service.write, true, column);
    }

    const logPrivileges = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'] as const;
    for (const privilege of logPrivileges) {
      for (const role of ['anon', 'authenticated'] as const) {
        const allowed = await one<{ ok: boolean }>(
          `SELECT has_table_privilege($1, 'public.property_outreach_log', $2) AS ok`,
          [role, privilege],
        );
        assert.equal(allowed.ok, false, `${role} ${privilege} property_outreach_log`);
      }
      const service = await one<{ ok: boolean }>(
        `SELECT has_table_privilege('service_role', 'public.property_outreach_log', $1) AS ok`,
        [privilege],
      );
      assert.equal(service.ok, true, `service_role ${privilege}`);
    }

    const logSecurity = await one<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `SELECT c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname = 'property_outreach_log'`,
    );
    assert.equal(logSecurity.relrowsecurity, true);
    assert.equal(logSecurity.relforcerowsecurity, false);

    const cascade = await one<{ confdeltype: string }>(
      `SELECT c.confdeltype
       FROM pg_constraint c
       JOIN pg_class rel ON rel.oid = c.conrelid
       WHERE rel.relname = 'property_outreach_log' AND c.contype = 'f'`,
    );
    assert.equal(cascade.confdeltype, 'c');

    await pool.query(
      `UPDATE properties
       SET reviewed_at = clock_timestamp(),
           reviewed_by = '11111111-1111-4111-8111-111111111111',
           min_price = 100
       WHERE id = $1`,
      [id],
    );
    const published = await one<{ updated_at: string }>(
      `SELECT updated_at::text AS updated_at FROM properties WHERE id = $1`,
      [id],
    );

    await withRole('service_role', async (client) => {
      await client.query(
        `INSERT INTO property_outreach_log (
           property_id, direction, sent_at, counterpart_email, subject,
           has_attachments, attachment_count
         ) VALUES
           ($1, 'out', '2026-10-01T09:00:00Z', 'dana@levi-law.example', 'first', false, 0),
           ($1, 'out', '2026-10-02T09:00:00Z', 'dana@levi-law.example', 'second', false, 0)`,
        [id],
      );
      const sent = await client.query<{
        status: string;
        sent_matches: boolean;
        reply_count: number;
        price_same: boolean;
        proposals: string;
      }>(
        `SELECT outreach_status AS status,
                outreach_sent_at = '2026-10-02T09:00:00Z'::timestamptz AS sent_matches,
                outreach_reply_count AS reply_count,
                min_price = 100 AS price_same,
                (SELECT count(*) FROM property_change_proposals WHERE property_id = $1) AS proposals
         FROM properties WHERE id = $1`,
        [id],
      );
      assert.equal(sent.rows[0]?.status, 'sent');
      assert.equal(sent.rows[0]?.sent_matches, true);
      assert.equal(sent.rows[0]?.reply_count, 0);
      assert.equal(sent.rows[0]?.price_same, true);
      assert.equal(Number(sent.rows[0]?.proposals), 0);

      await client.query(
        `INSERT INTO property_outreach_log (
           property_id, direction, sent_at, counterpart_email, has_attachments, attachment_count
         ) VALUES
           ($1, 'in', '2026-10-03T09:00:00Z', 'dana@levi-law.example', true, 2),
           ($1, 'in', '2026-10-04T09:00:00Z', 'dana@levi-law.example', false, 0),
           ($1, 'out', '2026-10-05T09:00:00Z', 'dana@levi-law.example', false, 0)`,
        [id],
      );
      const replied = await client.query<{
        status: string;
        sent_matches: boolean;
        replied_matches: boolean;
        reply_count: number;
        has_documents: boolean;
        price_same: boolean;
        updated_same: boolean;
      }>(
        `SELECT outreach_status AS status,
                outreach_sent_at = '2026-10-02T09:00:00Z'::timestamptz AS sent_matches,
                outreach_replied_at = '2026-10-04T09:00:00Z'::timestamptz AS replied_matches,
                outreach_reply_count AS reply_count,
                outreach_reply_has_documents AS has_documents,
                min_price = 100 AS price_same,
                updated_at = $2::timestamptz AS updated_same
         FROM properties WHERE id = $1`,
        [id, published.updated_at],
      );
      assert.equal(replied.rows[0]?.status, 'replied');
      assert.equal(replied.rows[0]?.sent_matches, true);
      assert.equal(replied.rows[0]?.replied_matches, true);
      assert.equal(replied.rows[0]?.reply_count, 2);
      assert.equal(replied.rows[0]?.has_documents, true);
      assert.equal(replied.rows[0]?.price_same, true);
      assert.equal(replied.rows[0]?.updated_same, true);

      await client.query(
        `UPDATE properties
         SET min_price = 999,
             outreach_reply_summary = 'מכירה רגילה',
             not_receivership = true
         WHERE id = $1`,
        [id],
      );
      const mixed = await client.query<{
        price_same: boolean;
        summary: string;
        not_receivership: boolean;
        status: string;
        proposal_count: string;
        has_price: boolean;
        has_outreach: boolean;
      }>(
        `SELECT min_price = 100 AS price_same,
                outreach_reply_summary AS summary,
                not_receivership,
                outreach_status AS status,
                (SELECT count(*) FROM property_change_proposals
                  WHERE property_id = $1 AND status = 'pending') AS proposal_count,
                (SELECT bool_or(jsonb_exists(proposed, 'min_price'))
                  FROM property_change_proposals
                  WHERE property_id = $1 AND status = 'pending') AS has_price,
                (SELECT bool_or(
                    jsonb_exists(proposed, 'outreach_reply_summary')
                    OR jsonb_exists(proposed, 'not_receivership')
                  )
                  FROM property_change_proposals
                  WHERE property_id = $1 AND status = 'pending') AS has_outreach
         FROM properties WHERE id = $1`,
        [id],
      );
      assert.equal(mixed.rows[0]?.price_same, true);
      assert.equal(mixed.rows[0]?.summary, 'מכירה רגילה');
      assert.equal(mixed.rows[0]?.not_receivership, true);
      assert.equal(mixed.rows[0]?.status, 'replied');
      assert.equal(Number(mixed.rows[0]?.proposal_count), 1);
      assert.equal(mixed.rows[0]?.has_price, true);
      assert.equal(mixed.rows[0]?.has_outreach, false);
    });

    await expectRoleDenied('anon', 'SELECT outreach_status FROM properties WHERE id = $1', [id]);
    await expectRoleDenied('authenticated', 'SELECT outreach_status FROM properties WHERE id = $1', [id]);
    await expectRoleDenied('anon', 'SELECT id FROM property_outreach_log');
    await expectRoleDenied('authenticated', 'INSERT INTO property_outreach_log (property_id, direction) VALUES ($1, $2)', [id, 'out']);

    await withRole('anon', async (client) => {
      const listed = await client.query<{ id: string; city: string }>(
        `SELECT id, city FROM properties_with_days_left WHERE id = $1`,
        [id],
      );
      assert.equal(listed.rowCount, 1);
      assert.equal(listed.rows[0]?.id, id);
    });
  });
});

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const OUTSIDER_ID = '22222222-2222-4222-8222-222222222222';
const SHA = 'a'.repeat(64);
const PATH = `2026/10/${SHA}.jpg`;

/** A logged-in Supabase user: role authenticated with a JWT subject. */
async function asUser<T>(userId: string, run: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ role: 'authenticated', sub: userId }),
    ]);
    await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId]);
    await client.query('SET LOCAL ROLE authenticated');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function registerFile(client: pg.PoolClient, sha = SHA, path = PATH) {
  const result = await client.query<{ id: string; created: boolean }>(
    `SELECT * FROM register_source_document(
       p_source_type => 'newspaper_photo',
       p_publication_name => 'ישראל היום',
       p_published_on => '2026-10-16',
       p_page => '31',
       p_storage_path => $1,
       p_sha256 => $2,
       p_mime_type => 'image/jpeg',
       p_byte_size => 1234
     )`,
    [path, sha],
  );
  return result.rows[0];
}

describe('original ads (015)', { concurrency: 1 }, () => {
  beforeEach(async () => {
    await pool.query(`
      TRUNCATE property_sources, source_documents, audit_log, admin_users, alerts,
        subscriber_preferences, properties, subscribers, receivers, areas
      RESTART IDENTITY CASCADE
    `);
    await pool.query(`DELETE FROM storage.objects WHERE bucket_id = 'ad-sources'`);
    await pool.query(`INSERT INTO admin_users (user_id, email) VALUES ($1, 'or@example.org')`, [ADMIN_ID]);
  });

  it('creates a private bucket that only admins can read or upload to', async () => {
    const bucket = await one<{ public: boolean }>(`SELECT public FROM storage.buckets WHERE id = 'ad-sources'`);
    assert.equal(bucket.public, false);

    const policies = await pool.query<{ policyname: string; cmd: string; roles: string; qual: string | null; with_check: string | null }>(`
      SELECT policyname, cmd, roles::text AS roles, qual, with_check
      FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'ad_sources_%'
    `);
    const names = policies.rows.map((row) => `${row.policyname}:${row.cmd}`).sort();
    assert.deepEqual(names, [
      'ad_sources_admin_insert:INSERT',
      'ad_sources_admin_read:SELECT',
      'ad_sources_service_read:SELECT',
    ]);
    for (const row of policies.rows) {
      assert.doesNotMatch(row.roles, /anon/);
      if (row.roles.includes('authenticated')) {
        assert.match(`${row.qual ?? ''} ${row.with_check ?? ''}`, /is_admin/);
      }
    }
  });

  it('hides sources from anon and from logged-in users who are not admins', async () => {
    for (const table of ['source_documents', 'property_sources', 'admin_source_documents']) {
      await expectRoleDenied('anon', `SELECT 1 FROM ${table}`);
    }
    await expectRoleDenied('anon', `SELECT * FROM register_source_document('manual', p_raw_text => 'x')`);
    await expectRoleDenied('anon', `SELECT * FROM admin_search_properties('x')`);

    await pool.query(
      `INSERT INTO source_documents (source_type, raw_text) VALUES ('manual', 'internal')`,
    );
    await asUser(OUTSIDER_ID, async (client) => {
      const rows = await client.query('SELECT * FROM source_documents');
      assert.equal(rows.rowCount, 0);
      await expectPgCode(
        () => client.query(`SELECT * FROM register_source_document('manual', p_raw_text => 'x')`),
        '42501',
      );
    });
  });

  it('registers a file only after it is uploaded, and stores the same file once', async () => {
    await asUser(ADMIN_ID, async (client) => {
      await expectPgCode(() => registerFile(client), 'P0002');
    });

    await pool.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('ad-sources', $1)`, [PATH]);
    const first = await asUser(ADMIN_ID, (client) => registerFile(client));
    assert.equal(first.created, true);
    const again = await asUser(ADMIN_ID, (client) => registerFile(client));
    assert.equal(again.created, false);
    assert.equal(again.id, first.id);

    const row = await one<{ created_by: string; publication_name: string; linked_properties: number }>(
      'SELECT created_by, publication_name, linked_properties FROM admin_source_documents WHERE id = $1',
      [first.id],
    );
    assert.equal(row.created_by, ADMIN_ID);
    assert.equal(row.publication_name, 'ישראל היום');
    assert.equal(row.linked_properties, 0);

    await expectPgCode(
      () => pool.query(
        `INSERT INTO source_documents (source_type, storage_path, sha256, mime_type, byte_size)
         VALUES ('web', '../escape.jpg', $1, 'image/jpeg', 1)`,
        ['b'.repeat(64)],
      ),
      '23514',
    );
  });

  it('links listings in any status, finds them, and unlinks without deleting', async () => {
    const propertyId = await insertProperty({ address: 'הרצל 12', city: 'חיפה', status: 'new' });
    const sourceId = await asUser(ADMIN_ID, async (client) => {
      const result = await client.query<{ id: string }>(
        `SELECT id FROM register_source_document('manual', p_raw_text => 'מודעה בטקסט')`,
      );
      return result.rows[0].id;
    });

    const found = await asUser(ADMIN_ID, (client) =>
      client.query<{ id: string; status: string }>(`SELECT id, status::text FROM admin_search_properties('הרצל')`),
    );
    assert.deepEqual(found.rows, [{ id: propertyId, status: 'new' }]);

    const linkId = await asUser(ADMIN_ID, async (client) => {
      const result = await client.query<{ id: string }>(
        'SELECT link_property_source($1, $2, $3) AS id',
        [propertyId, sourceId, 'דירת 4 חדרים'],
      );
      return result.rows[0].id;
    });
    const links = await asUser(ADMIN_ID, (client) =>
      client.query<{ property_id: string; ad_text: string }>('SELECT property_id, ad_text FROM admin_source_links($1)', [sourceId]),
    );
    assert.deepEqual(links.rows, [{ property_id: propertyId, ad_text: 'דירת 4 חדרים' }]);

    await asUser(ADMIN_ID, (client) => client.query('SELECT unlink_property_source($1)', [linkId]));
    const afterUnlink = await asUser(ADMIN_ID, (client) => client.query('SELECT * FROM admin_source_links($1)', [sourceId]));
    assert.equal(afterUnlink.rowCount, 0);
    const kept = await one<{ count: string }>('SELECT count(*) FROM property_sources');
    assert.equal(kept.count, '1');

    const relinked = await asUser(ADMIN_ID, async (client) => {
      const result = await client.query<{ id: string }>('SELECT link_property_source($1, $2) AS id', [propertyId, sourceId]);
      return result.rows[0].id;
    });
    assert.equal(relinked, linkId);

    const audit = await pool.query<{ table_name: string; actor: string }>(
      `SELECT table_name, actor FROM audit_log WHERE table_name <> 'properties' ORDER BY at`,
    );
    assert.ok(audit.rowCount && audit.rowCount >= 4);
    assert.ok(audit.rows.every((row) => row.actor === ADMIN_ID));
  });

  it('archives instead of deleting, and gives service_role read only', async () => {
    const sourceId = await asUser(ADMIN_ID, async (client) => {
      const result = await client.query<{ id: string }>(
        `SELECT id FROM register_source_document('web', p_external_url => 'https://example.org/ad')`,
      );
      return result.rows[0].id;
    });

    await expectPgCode(() => pool.query('DELETE FROM source_documents WHERE id = $1', [sourceId]), '23001');

    await asUser(ADMIN_ID, (client) => client.query(`SELECT archive_source_document($1, 'כפילות')`, [sourceId]));
    const archived = await one<{ is_archived: boolean; archive_reason: string }>(
      'SELECT is_archived, archive_reason FROM source_documents WHERE id = $1',
      [sourceId],
    );
    assert.deepEqual(archived, { is_archived: true, archive_reason: 'כפילות' });

    await withRole('service_role', async (client) => {
      const rows = await client.query('SELECT id FROM source_documents');
      assert.equal(rows.rowCount, 1);
    });
    await expectRoleDenied('service_role', `INSERT INTO source_documents (source_type, raw_text) VALUES ('manual', 'x')`);
  });

  it('stores one WGS84 point, publishes lat/lng, and does not let service_role move a reviewed pin', async () => {
    const columns = await pool.query<{ column_name: string; data_type: string }>(
      `SELECT column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'properties'
         AND column_name IN ('lat', 'lng', 'geo_source', 'geo_precision', 'geocoded_at')`,
    );
    const byName = new Map(columns.rows.map((column) => [column.column_name, column.data_type]));
    assert.equal(byName.get('lat'), 'double precision');
    assert.equal(byName.get('lng'), 'double precision');
    assert.equal(byName.get('geo_source'), 'text');
    assert.equal(byName.get('geo_precision'), 'text');
    assert.equal(byName.get('geocoded_at'), 'timestamp with time zone');

    const viewColumns = await pool.query<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'properties_with_days_left'`,
    );
    const viewNames = viewColumns.rows.map((row) => row.column_name);
    assert.equal(viewNames.includes('lat'), true);
    assert.equal(viewNames.includes('lng'), true);
    for (const hidden of ['geo_source', 'geo_precision', 'geocoded_at', 'reviewed_at', 'reviewed_by']) {
      assert.equal(viewNames.includes(hidden), false, hidden);
    }

    const index = await one<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'properties_geo_bbox_idx'`,
    );
    assert.match(index.indexdef, /gist/i);
    assert.match(index.indexdef, /point\(lng, lat\)/i);

    const guard = await one<{ definition: string }>(
      `SELECT pg_get_functiondef('properties_guard_publication()'::regprocedure) AS definition`,
    );
    assert.match(guard.definition, /NEW\.lat := OLD\.lat/);
    assert.match(guard.definition, /NEW\.geocoded_at := OLD\.geocoded_at/);

    const latGrant = await one<{ ok: boolean }>(
      `SELECT has_column_privilege('anon', 'public.properties', 'lat', 'SELECT') AS ok`,
    );
    const sourceGrant = await one<{ ok: boolean }>(
      `SELECT has_column_privilege('anon', 'public.properties', 'geo_source', 'SELECT') AS ok`,
    );
    assert.equal(latGrant.ok, true);
    assert.equal(sourceGrant.ok, false);

    const activeId = await insertProperty({ address: 'Map street 1', city: 'חיפה', status: 'active' });
    await pool.query(
      `UPDATE properties
       SET lat = 32.5, lng = 34.5, geo_source = 'parcel', geo_precision = 'parcel', geocoded_at = now()
       WHERE id = $1`,
      [activeId],
    );
    await expectPgCode(
      () => pool.query(`UPDATE properties SET geo_source = 'gps' WHERE id = $1`, [activeId]),
      '23514',
    );
    await expectPgCode(
      () => pool.query(`UPDATE properties SET lat = 32, lng = NULL WHERE id = $1`, [activeId]),
      '23514',
    );
    await expectPgCode(
      () => pool.query(
        `UPDATE properties SET geo_source = 'parcel', lat = NULL, lng = NULL, geo_precision = NULL WHERE id = $1`,
        [activeId],
      ),
      '23514',
    );

    const manualId = await insertProperty({ address: 'Manual map 2', city: 'חיפה', status: 'active' });
    await pool.query(
      `UPDATE properties SET geo_source = 'manual' WHERE id = $1`,
      [manualId],
    );
    const manual = await one<{ geo_source: string; lat: number | null }>(
      `SELECT geo_source, lat FROM properties WHERE id = $1`,
      [manualId],
    );
    assert.equal(manual.geo_source, 'manual');
    assert.equal(manual.lat, null);

    await withRole('anon', async (client) => {
      const point = await client.query<{ lat: number; lng: number }>(
        'SELECT lat, lng FROM properties_with_days_left WHERE id = $1',
        [activeId],
      );
      assert.equal(point.rowCount, 1);
      assert.equal(point.rows[0]?.lat, 32.5);
      assert.equal(point.rows[0]?.lng, 34.5);
      const fromTable = await client.query<{ lat: number }>(
        'SELECT lat FROM properties WHERE id = $1',
        [activeId],
      );
      assert.equal(fromTable.rows[0]?.lat, 32.5);
    });
    await expectRoleDenied('anon', 'SELECT geo_source FROM properties');
    await expectRoleDenied('anon', 'SELECT geo_precision, geocoded_at FROM properties');

    const reviewedId = await insertProperty({ address: 'Reviewed map 3', city: 'חיפה', status: 'active' });
    await pool.query(
      `UPDATE properties
       SET reviewed_at = now(),
           reviewed_by = '10000000-0000-4000-8000-000000000099',
           lat = 32.5,
           lng = 34.5,
           geo_source = 'manual',
           geocoded_at = now()
       WHERE id = $1`,
      [reviewedId],
    );
    await withRole('service_role', async (client) => {
      const pinned = await client.query<{ lat: number; lng: number; geo_source: string }>(
        `UPDATE properties
         SET lat = 31, lng = 35, geo_source = 'address', geo_precision = 'street'
         WHERE id = $1
         RETURNING lat, lng, geo_source`,
        [reviewedId],
      );
      assert.equal(pinned.rows[0]?.lat, 32.5);
      assert.equal(pinned.rows[0]?.lng, 34.5);
      assert.equal(pinned.rows[0]?.geo_source, 'manual');
    });

    const freshId = await insertProperty({ address: 'Fresh map 4', city: 'חיפה', status: 'new' });
    await withRole('service_role', async (client) => {
      const written = await client.query<{ lat: number; geo_source: string }>(
        `UPDATE properties
         SET lat = 31.5, lng = 34.75, geo_source = 'address', geo_precision = 'city', geocoded_at = now()
         WHERE id = $1
         RETURNING lat, geo_source`,
        [freshId],
      );
      assert.equal(written.rows[0]?.lat, 31.5);
      assert.equal(written.rows[0]?.geo_source, 'address');
    });
  });
});

const PHOTO_DOC_SHA = 'd'.repeat(64);

async function insertPhotoDocument(propertyId: string, options: { mime?: string; docType?: string; sha?: string } = {}) {
  const sha = options.sha ?? PHOTO_DOC_SHA;
  const mime = options.mime ?? 'application/pdf';
  const row = await one<{ id: string }>(
    `INSERT INTO property_documents (
       property_id, doc_type, file_name, storage_path, mime_type, size_bytes, sha256, document_date
     ) VALUES ($1, $2, 'shuma.pdf', $3, $4, 1000, $5, '2026-09-01')
     RETURNING id`,
    [propertyId, options.docType ?? 'appraisal', `properties/${propertyId}/${sha}-shuma`, mime, sha],
  );
  return row.id;
}

const CANDIDATE_INSERT = `
  INSERT INTO property_photo_candidates (
    property_id, source_document_id, source_kind, page, bbox, sha256, width, height,
    storage_path, classification, quality, flags, blur_required, classifier, scanner_version
  ) VALUES ($1, $2, 'pdf_embedded', 7, $3, $4, 1600, 1200, $5, $6, 'high', $7, $8, 'bobo-manual', 'v1')
  RETURNING id`;

function candidateParams(
  propertyId: string,
  documentId: string,
  sha: string,
  options: { bbox?: number[] | null; path?: string; classification?: string; flags?: object; blur?: boolean } = {},
) {
  return [
    propertyId,
    documentId,
    options.bbox === undefined ? [100, 120, 900, 700] : options.bbox,
    sha,
    options.path ?? `properties/${propertyId}/${sha}.jpg`,
    options.classification ?? 'facade',
    JSON.stringify(options.flags ?? {}),
    options.blur ?? false,
  ];
}

async function insertCandidate(
  propertyId: string,
  documentId: string,
  sha: string,
  options: Parameters<typeof candidateParams>[3] = {},
): Promise<string> {
  const row = await one<{ id: string }>(CANDIDATE_INSERT, candidateParams(propertyId, documentId, sha, options));
  return row.id;
}

async function asService<T>(run: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role: 'service_role' })]);
    await client.query('SET LOCAL ROLE service_role');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

describe('property photos (017)', { concurrency: 1 }, () => {
  beforeEach(async () => {
    await pool.query(`
      TRUNCATE property_photo_candidates, property_document_photo_scans, property_documents,
        audit_log, admin_users, alerts, subscriber_preferences, properties, subscribers, receivers, areas
      RESTART IDENTITY CASCADE
    `);
    await pool.query(`DELETE FROM storage.objects WHERE bucket_id IN ('property-images', 'property-photo-candidates')`);
    await pool.query(`INSERT INTO admin_users (user_id, email) VALUES ($1, 'or@example.org')`, [ADMIN_ID]);
  });

  it('accepts photos, DOCX, and tenders in property_documents and never publishes a raw image', async () => {
    const propertyId = await insertProperty({ address: 'Photo docs 1', status: 'active' });
    await insertPhotoDocument(propertyId, { mime: 'image/jpeg', docType: 'photo', sha: '1'.repeat(64) });
    await insertPhotoDocument(propertyId, { mime: 'image/heic', docType: 'photo', sha: '2'.repeat(64) });
    await insertPhotoDocument(propertyId, {
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      docType: 'tender',
      sha: '3'.repeat(64),
    });
    // 012 rules still hold.
    await expectPgCode(() => insertPhotoDocument(propertyId, { mime: 'image/gif', sha: '4'.repeat(64) }), '23514');
    await expectPgCode(() => insertPhotoDocument(propertyId, { docType: 'selfie', sha: '5'.repeat(64) }), '23514');
    await expectPgCode(
      () =>
        pool.query(
          `UPDATE property_documents
           SET approved_for_publish = true, approved_at = now(), approved_by = $1
           WHERE mime_type = 'image/jpeg'`,
          [ADMIN_ID],
        ),
      '23514',
    );
    const pdf = await insertPhotoDocument(propertyId, { sha: '6'.repeat(64) });
    await pool.query(
      `UPDATE property_documents SET approved_for_publish = true, approved_at = now(), approved_by = $1 WHERE id = $2`,
      [ADMIN_ID, pdf],
    );
    const publicDocs = await withRole('anon', (client) =>
      client.query<{ id: string }>('SELECT id FROM property_documents_public'),
    );
    assert.deepEqual(publicDocs.rows.map((row) => row.id), [pdf]);
  });

  it('creates a private candidate bucket and keeps candidates and scans away from anon', async () => {
    const bucket = await one<{ public: boolean }>(
      `SELECT public FROM storage.buckets WHERE id = 'property-photo-candidates'`,
    );
    assert.equal(bucket.public, false);
    const policies = await pool.query<{ policyname: string; roles: string; qual: string | null }>(`
      SELECT policyname, roles::text AS roles, qual
      FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'property_photo_candidates_%'
    `);
    assert.deepEqual(policies.rows.map((row) => row.policyname).sort(), [
      'property_photo_candidates_admin_read',
      'property_photo_candidates_service_all',
    ]);
    for (const row of policies.rows) {
      assert.doesNotMatch(row.roles, /anon/);
      if (row.roles.includes('authenticated')) {
        assert.match(row.qual ?? '', /is_admin/);
      }
    }

    for (const table of ['property_photo_candidates', 'property_document_photo_scans']) {
      await expectRoleDenied('anon', `SELECT 1 FROM ${table}`);
      const rls = await one<{ relrowsecurity: boolean }>(
        `SELECT relrowsecurity FROM pg_class WHERE oid = $1::regclass`,
        [table],
      );
      assert.equal(rls.relrowsecurity, true);
    }
    await expectRoleDenied('service_role', 'DELETE FROM property_photo_candidates');

    const privileges = await one<Record<string, boolean>>(`
      SELECT
        has_function_privilege('anon', 'approve_property_photo(uuid, boolean, integer, text)', 'EXECUTE') AS anon_approve,
        has_function_privilege('service_role', 'approve_property_photo(uuid, boolean, integer, text)', 'EXECUTE')
          AS service_approve,
        has_function_privilege('service_role', 'reject_property_photo(uuid, text, text)', 'EXECUTE') AS service_reject,
        has_function_privilege('authenticated', 'approve_property_photo(uuid, boolean, integer, text)', 'EXECUTE')
          AS authenticated_approve,
        has_function_privilege('service_role', 'mark_property_photo_published(uuid)', 'EXECUTE') AS service_publish,
        has_function_privilege('anon', 'mark_property_photo_published(uuid)', 'EXECUTE') AS anon_publish,
        has_table_privilege('anon', 'property_photos_public', 'SELECT') AS anon_view
    `);
    assert.deepEqual(privileges, {
      anon_approve: false,
      service_approve: false,
      service_reject: false,
      authenticated_approve: true,
      service_publish: true,
      anon_publish: false,
      anon_view: true,
    });

    // A logged-in user who is not an admin sees no rows.
    const propertyId = await insertProperty({ address: 'Photo hidden 2', status: 'active' });
    const documentId = await insertPhotoDocument(propertyId);
    await insertCandidate(propertyId, documentId, 'e'.repeat(64));
    const outsider = await asUser(OUTSIDER_ID, (client) => client.query('SELECT 1 FROM property_photo_candidates'));
    assert.equal(outsider.rowCount, 0);
    const admin = await asUser(ADMIN_ID, (client) => client.query('SELECT 1 FROM property_photo_candidates'));
    assert.equal(admin.rowCount, 1);
  });

  it('lets the script write pending candidates and scans but never approve or publish', async () => {
    const propertyId = await insertProperty({ address: 'Photo script 3', status: 'active' });
    const documentId = await insertPhotoDocument(propertyId);
    const sha = 'f'.repeat(64);

    const candidateId = await asService(async (client) => {
      await client.query(
        `INSERT INTO property_document_photo_scans (document_id, scanner_version, classifier)
         VALUES ($1, 'v1', 'bobo-manual')`,
        [documentId],
      );
      await client.query(
        `UPDATE property_document_photo_scans
         SET status = 'done', finished_at = now(), pages_total = 12, candidates_found = 1
         WHERE document_id = $1`,
        [documentId],
      );
      const inserted = await client.query<{ id: string }>(CANDIDATE_INSERT, candidateParams(propertyId, documentId, sha));
      return inserted.rows[0].id;
    });
    await expectPgCode(
      () =>
        pool.query(
          `INSERT INTO property_document_photo_scans (document_id, scanner_version, classifier) VALUES ($1, 'v1', 'x')`,
          [documentId],
        ),
      '23505',
    );

    await withRole('service_role', async (client) => {
      await expectPgCode(
        () => client.query(`UPDATE property_photo_candidates SET status = 'approved' WHERE id = $1`, [candidateId]),
        '42501',
      );
    });
    for (const change of [
      `public_path = 'properties/' || property_id || '/' || sha256 || '.jpg'`,
      `published_at = now()`,
      `decided_via = 'owner'`,
    ]) {
      await withRole('service_role', async (client) => {
        await expectPgCode(
          () => client.query(`UPDATE property_photo_candidates SET ${change} WHERE id = $1`, [candidateId]),
          '42501',
        );
      });
    }
    await withRole('service_role', async (client) => {
      await expectPgCode(
        () =>
          client.query(
            `INSERT INTO property_photo_candidates (
               property_id, source_document_id, source_kind, page, sha256, width, height, storage_path,
               classification, quality, classifier, scanner_version, status, decided_at, decided_via, public_path
             ) VALUES ($1, $2, 'pdf_embedded', 1, $3, 10, 10, $4, 'facade', 'high', 'x', 'v1',
               'approved', now(), 'owner', $5)`,
            [propertyId, documentId, '9'.repeat(64), `properties/${propertyId}/${'9'.repeat(64)}.jpg`,
              `properties/${propertyId}/${'9'.repeat(64)}.jpg`],
          ),
        '42501',
      );
    });
    await expectRoleDenied('service_role', 'SELECT approve_property_photo($1)', [candidateId]);
    await expectRoleDenied('service_role', 'SELECT mark_property_photo_published($1)', [candidateId]);

    // Pending rows can be reclassified, and junk can be rejected automatically.
    await asService(async (client) => {
      await client.query(
        `UPDATE property_photo_candidates SET classification = 'interior', subject = 'living room' WHERE id = $1`,
        [candidateId],
      );
      await client.query(
        `UPDATE property_photo_candidates
         SET status = 'rejected', rejected_reason = 'auto_junk', decided_at = now(), decided_via = 'auto'
         WHERE id = $1`,
        [candidateId],
      );
    });
    const audit = await pool.query<{ action: string }>(
      `SELECT action FROM audit_log WHERE table_name = 'property_photo_candidates' AND row_id = $1`,
      [candidateId],
    );
    assert.deepEqual(audit.rows.map((row) => row.action).sort(), ['insert', 'status_change', 'update']);
    // Once decided, the script cannot edit it.
    await withRole('service_role', async (client) => {
      await expectPgCode(
        () => client.query(`UPDATE property_photo_candidates SET subject = 'x' WHERE id = $1`, [candidateId]),
        '42501',
      );
    });
  });

  it('checks crop boxes, paths, blur flags, and that the document belongs to the same property', async () => {
    const propertyId = await insertProperty({ address: 'Photo checks 4', status: 'active' });
    const otherId = await insertProperty({ address: 'Photo checks other 5', status: 'active' });
    const documentId = await insertPhotoDocument(propertyId);
    const sha = (digit: string) => digit.repeat(64);

    await expectPgCode(() => insertCandidate(propertyId, documentId, sha('1'), { bbox: [0, 0, 1200, 10] }), '23514');
    await expectPgCode(() => insertCandidate(propertyId, documentId, sha('1'), { bbox: [500, 0, 100, 10] }), '23514');
    await expectPgCode(() => insertCandidate(propertyId, documentId, sha('1'), { bbox: [1, 2, 3] }), '23514');
    await expectPgCode(
      () => insertCandidate(propertyId, documentId, sha('1'), { path: `properties/${propertyId}/other.jpg` }),
      '23514',
    );
    await expectPgCode(
      () => insertCandidate(propertyId, documentId, sha('1'), { path: `properties/${otherId}/${sha('1')}.jpg` }),
      '23514',
    );
    await expectPgCode(
      () => insertCandidate(propertyId, documentId, sha('1'), { flags: { faces: true }, blur: false }),
      '23514',
    );
    await expectPgCode(
      () => insertCandidate(propertyId, documentId, sha('1'), { classification: 'selfie' }),
      '23514',
    );
    await expectPgCode(() => insertCandidate(otherId, documentId, sha('1'), {
      path: `properties/${otherId}/${sha('1')}.jpg`,
    }), '23503');

    await insertCandidate(propertyId, documentId, sha('1'), { bbox: null });
    await expectPgCode(() => insertCandidate(propertyId, documentId, sha('1')), '23505');
  });

  it('publishes only approved, uploaded photos of a public listing', async () => {
    const activeId = await insertProperty({ address: 'Photo public 6', status: 'active' });
    const newId = await insertProperty({ address: 'Photo new 7', status: 'new' });
    const archivedId = await insertProperty({
      address: 'Photo archived 8',
      status: 'active',
      isArchived: true,
      archivedAt: '2020-01-01T00:00:00Z',
    });
    const sha = (digit: string) => digit.repeat(64);
    const activeDoc = await insertPhotoDocument(activeId);
    const newDoc = await insertPhotoDocument(newId);
    const archivedDoc = await insertPhotoDocument(archivedId);

    const approvedId = await insertCandidate(activeId, activeDoc, sha('1'));
    const pendingId = await insertCandidate(activeId, activeDoc, sha('2'));
    const unpublishedId = await insertCandidate(activeId, activeDoc, sha('3'));
    const newListingId = await insertCandidate(newId, newDoc, sha('4'), {
      path: `properties/${newId}/${sha('4')}.jpg`,
    });
    const archivedListingId = await insertCandidate(archivedId, archivedDoc, sha('5'), {
      path: `properties/${archivedId}/${sha('5')}.jpg`,
    });

    // Or approves as admin. The owner (no admin user yet) can too.
    const path = await asUser(ADMIN_ID, async (client) => {
      const result = await client.query<{ path: string }>('SELECT approve_property_photo($1) AS path', [approvedId]);
      return result.rows[0].path;
    });
    assert.equal(path, `properties/${activeId}/${sha('1')}.jpg`);
    for (const id of [unpublishedId, newListingId, archivedListingId]) {
      await pool.query('SELECT approve_property_photo($1)', [id]);
    }
    const decided = await one<{ decided_via: string; decided_by: string | null }>(
      'SELECT decided_via, decided_by FROM property_photo_candidates WHERE id = $1',
      [approvedId],
    );
    assert.deepEqual(decided, { decided_via: 'admin', decided_by: ADMIN_ID });
    const ownerDecided = await one<{ decided_via: string; decided_by: string | null }>(
      'SELECT decided_via, decided_by FROM property_photo_candidates WHERE id = $1',
      [unpublishedId],
    );
    assert.deepEqual(ownerDecided, { decided_via: 'owner', decided_by: null });

    await expectPgCode(
      () => asUser(OUTSIDER_ID, (client) => client.query('SELECT approve_property_photo($1)', [pendingId])),
      '42501',
    );

    // Nothing is public before the file is uploaded and published.
    let visible = await withRole('anon', (client) => client.query('SELECT id FROM property_photos_public'));
    assert.equal(visible.rowCount, 0);

    await asService((client) => client.query('SELECT mark_property_photo_published($1)', [approvedId])).then(
      () => assert.fail('published without a file'),
      (error) => assert.equal(pgErrorCode(error), 'P0002'),
    );
    for (const [propertyId, digit] of [[activeId, '1'], [newId, '4'], [archivedId, '5']]) {
      await pool.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('property-images', $1)`, [
        `properties/${propertyId}/${sha(digit)}.jpg`,
      ]);
    }
    await asService(async (client) => {
      for (const id of [approvedId, newListingId, archivedListingId]) {
        await client.query('SELECT mark_property_photo_published($1)', [id]);
      }
    });

    visible = await withRole('anon', (client) => client.query('SELECT * FROM property_photos_public'));
    assert.deepEqual(visible.rows.map((row) => row.id), [approvedId]);
    assert.deepEqual(Object.keys(visible.rows[0]).sort(), [
      'classification',
      'height',
      'id',
      'is_cover',
      'property_id',
      'public_path',
      'published_at',
      'sort_order',
      'subject',
      'width',
    ]);

    // Cover: copies the URL into properties.image_url as a real uploaded photo.
    const url = `https://example.supabase.co/storage/v1/object/public/property-images/${path}`;
    await expectPgCode(
      () => pool.query('SELECT set_property_cover_photo($1, $2)', [approvedId, 'https://evil.example/x.jpg']),
      '22023',
    );
    await asUser(ADMIN_ID, (client) => client.query('SELECT set_property_cover_photo($1, $2)', [approvedId, url]));
    const cover = await one<{ image_url: string; image_source: string; image_is_illustrative: boolean }>(
      'SELECT image_url, image_source, image_is_illustrative FROM properties WHERE id = $1',
      [activeId],
    );
    assert.deepEqual(cover, { image_url: url, image_source: 'uploaded', image_is_illustrative: false });

    // Rejecting a published cover takes it off the site and off the listing.
    await pool.query(`SELECT reject_property_photo($1, 'or')`, [approvedId]);
    visible = await withRole('anon', (client) => client.query('SELECT id FROM property_photos_public'));
    assert.equal(visible.rowCount, 0);
    const after = await one<{ image_url: string | null; status: string; public_path: string | null }>(
      `SELECT p.image_url, c.status, c.public_path
       FROM property_photo_candidates AS c JOIN properties AS p ON p.id = c.property_id
       WHERE c.id = $1`,
      [approvedId],
    );
    assert.deepEqual(after, { image_url: null, status: 'rejected', public_path: path });
  });

  it('refuses a photo with faces or plates unless Or allows it', async () => {
    const propertyId = await insertProperty({ address: 'Photo faces 9', status: 'active' });
    const documentId = await insertPhotoDocument(propertyId);
    const id = await insertCandidate(propertyId, documentId, '7'.repeat(64), {
      flags: { faces: true },
      blur: true,
    });
    await expectPgCode(() => pool.query('SELECT approve_property_photo($1)', [id]), '22023');
    await pool.query('SELECT approve_property_photo($1, p_allow_flagged => true)', [id]);
    const row = await one<{ status: string }>('SELECT status FROM property_photo_candidates WHERE id = $1', [id]);
    assert.equal(row.status, 'approved');
    await expectPgCode(() => pool.query('SELECT approve_property_photo($1)', [null]), '22023');
    await expectPgCode(
      () => pool.query('SELECT approve_property_photo($1)', ['00000000-0000-4000-8000-000000000000']),
      'P0002',
    );
  });
});

describe('free geocoding (018)', { concurrency: 1 }, () => {
  beforeEach(async () => {
    await pool.query(`
      TRUNCATE geocode_cache, alerts, subscriber_preferences, properties, subscribers, receivers, areas
      RESTART IDENTITY CASCADE
    `);
  });

  const cacheInsert = (params: unknown[]) =>
    pool.query(
      `INSERT INTO geocode_cache (provider, lookup_key, found, lat, lng, details)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (provider, lookup_key) DO NOTHING`,
      params,
    );

  it('caches one answer per provider lookup, found or not found', async () => {
    await cacheInsert(['govmap', '7103/43', true, 32.06, 34.78, null]);
    await cacheInsert(['govmap', '7103/43', true, 1, 1, null]);
    await cacheInsert(['govmap', '7103/999', false, null, null, null]);
    await cacheInsert(['nominatim', 'הרצל 1|תל אביב יפו', true, 32.06, 34.78, JSON.stringify({ rank: 30 })]);
    await cacheInsert(['govmap_point', '179505,663865', true, 32.06, 34.78, JSON.stringify({ gush: 7103, helka: 43 })]);
    const rows = await pool.query<{ provider: string; lookup_key: string; found: boolean; lat: number | null }>(
      'SELECT provider, lookup_key, found, lat FROM geocode_cache ORDER BY provider, lookup_key',
    );
    assert.deepEqual(rows.rows, [
      { provider: 'govmap', lookup_key: '7103/43', found: true, lat: 32.06 },
      { provider: 'govmap', lookup_key: '7103/999', found: false, lat: null },
      { provider: 'govmap_point', lookup_key: '179505,663865', found: true, lat: 32.06 },
      { provider: 'nominatim', lookup_key: 'הרצל 1|תל אביב יפו', found: true, lat: 32.06 },
    ]);
  });

  it('rejects inconsistent cache rows and unknown providers', async () => {
    await expectPgCode(() => cacheInsert(['mapbox', 'k', false, null, null, null]), '23514');
    await expectPgCode(() => cacheInsert(['govmap', 'k', true, null, null, null]), '23514');
    await expectPgCode(() => cacheInsert(['govmap', 'k', false, 32, 34, null]), '23514');
    await expectPgCode(() => cacheInsert(['govmap', 'k', false, null, null, '{}']), '23514');
    await expectPgCode(() => cacheInsert(['govmap', 'k', true, 95, 34, null]), '23514');
    await expectPgCode(() => cacheInsert(['govmap', 'k', true, 32, 34, '[1]']), '23514');
    await expectPgCode(() => cacheInsert(['govmap', '', false, null, null, null]), '23514');
  });

  it('keeps the cache and parcel_source away from anon', async () => {
    await expectRoleDenied('anon', 'SELECT 1 FROM geocode_cache');
    await expectRoleDenied('authenticated', 'SELECT 1 FROM geocode_cache');
    await expectRoleDenied('service_role', 'DELETE FROM geocode_cache');
    const rls = await one<{ relrowsecurity: boolean }>(
      `SELECT relrowsecurity FROM pg_class WHERE oid = 'geocode_cache'::regclass`,
    );
    assert.equal(rls.relrowsecurity, true);
    const grant = await one<{ ok: boolean }>(
      `SELECT has_column_privilege('anon', 'public.properties', 'parcel_source', 'SELECT') AS ok`,
    );
    assert.equal(grant.ok, false);
    const viewColumns = await pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'properties_with_days_left'`,
    );
    const names = viewColumns.rows.map((row) => row.column_name);
    assert.equal(names.includes('parcel_source'), false);
    assert.equal(names.includes('gush'), true);
    const guard = await one<{ definition: string }>(
      `SELECT pg_get_functiondef('properties_guard_publication()'::regprocedure) AS definition`,
    );
    assert.match(guard.definition, /NEW\.parcel_source := OLD\.parcel_source/);
    assert.match(guard.definition, /NEW\.geocoded_at := OLD\.geocoded_at/);
    assert.match(guard.definition, /outreach_status/);
  });

  it('fills an empty gush and helka from the address, and never replaces the listing parcel', async () => {
    const empty = await insertProperty({ address: 'Geo empty 1' });
    const own = await insertProperty({ address: 'Geo own 2' });
    await pool.query('UPDATE properties SET gush = 6214, helka = 22 WHERE id = $1', [own]);

    for (const id of [empty, own]) {
      const result = await pool.query(UPDATE_LOCATION_SQL, [id, 32.06, 34.78, 'address', 'parcel', 7103, 43]);
      assert.equal(result.rowCount, 1);
    }
    const rows = await pool.query<{ id: string; gush: number; helka: number; parcel_source: string | null; geo_source: string }>(
      'SELECT id, gush, helka, parcel_source, geo_source FROM properties WHERE id = ANY($1)',
      [[empty, own]],
    );
    const byId = new Map(rows.rows.map((row) => [row.id, row]));
    assert.deepEqual(
      { ...byId.get(empty), id: undefined },
      { id: undefined, gush: 7103, helka: 43, parcel_source: 'address', geo_source: 'address' },
    );
    assert.deepEqual(
      { ...byId.get(own), id: undefined },
      { id: undefined, gush: 6214, helka: 22, parcel_source: null, geo_source: 'address' },
    );

    // A derived row with a point is done. The listing row with its own parcel and an address point is pending.
    const pending = await pool.query<{ id: string }>(LIST_PENDING_SQL, [null]);
    assert.deepEqual(pending.rows.map((row) => row.id), [own]);
  });

  it('clears parcel_source when documents bring the listing parcel, so the point moves', async () => {
    const id = await insertProperty({ address: 'Geo docs 3' });
    await pool.query(UPDATE_LOCATION_SQL, [id, 32.06, 34.78, 'address', 'parcel', 7103, 43]);
    let pending = await pool.query<{ id: string }>(LIST_PENDING_SQL, [null]);
    assert.equal(pending.rowCount, 0);

    await pool.query('UPDATE properties SET name = $2 WHERE id = $1', [id, 'unrelated edit']);
    let row = await one<{ parcel_source: string | null }>('SELECT parcel_source FROM properties WHERE id = $1', [id]);
    assert.equal(row.parcel_source, 'address');

    await pool.query('UPDATE properties SET helka = 44 WHERE id = $1', [id]);
    row = await one<{ parcel_source: string | null }>('SELECT parcel_source FROM properties WHERE id = $1', [id]);
    assert.equal(row.parcel_source, null);
    pending = await pool.query<{ id: string }>(LIST_PENDING_SQL, [null]);
    assert.deepEqual(pending.rows.map((r) => r.id), [id]);

    const moved = await pool.query(UPDATE_LOCATION_SQL, [id, 32.07, 34.79, 'parcel', 'parcel', null, null]);
    assert.equal(moved.rowCount, 1);
    const after = await one<{ geo_source: string; helka: number; lat: number }>(
      'SELECT geo_source, helka, lat FROM properties WHERE id = $1',
      [id],
    );
    assert.deepEqual(after, { geo_source: 'parcel', helka: 44, lat: 32.07 });

    await expectPgCode(
      () => pool.query(`UPDATE properties SET gush = NULL, helka = NULL, parcel_source = 'address' WHERE id = $1`, [id]),
      '23514',
    );
    await expectPgCode(() => pool.query(`UPDATE properties SET parcel_source = 'gps' WHERE id = $1`, [id]), '23514');
  });

  it('never overwrites a manual pin and retries rows without a point', async () => {
    const manual = await insertProperty({ address: 'Geo manual 4' });
    await pool.query(
      `UPDATE properties SET lat = 32, lng = 34, geo_source = 'manual', geocoded_at = now() WHERE id = $1`,
      [manual],
    );
    const flagged = await insertProperty({ address: 'Geo flagged 5' });
    // A pre-018 "needs a manual pin" row: attempted, no point. It is scanned again now.
    await pool.query('UPDATE properties SET geocoded_at = now() WHERE id = $1', [flagged]);
    const pending = await pool.query<{ id: string }>(LIST_PENDING_SQL, [null]);
    assert.deepEqual(pending.rows.map((row) => row.id), [flagged]);
    const result = await pool.query(UPDATE_LOCATION_SQL, [manual, 1, 1, 'parcel', 'parcel', null, null]);
    assert.equal(result.rowCount, 0);
    const comment = await one<{ comment: string }>(
      `SELECT col_description('properties'::regclass, attnum) AS comment
       FROM pg_attribute WHERE attrelid = 'properties'::regclass AND attname = 'geo_source'`,
    );
    assert.match(comment.comment, /since 018/);
  });
});

describe('appraisal facts (019)', { concurrency: 1 }, () => {
  beforeEach(async () => {
    await pool.query(`
      TRUNCATE property_appraisal_facts, property_photo_candidates, property_document_photo_scans,
        property_documents, audit_log, admin_users, alerts, subscriber_preferences, properties,
        subscribers, receivers, areas
      RESTART IDENTITY CASCADE
    `);
    await pool.query(`INSERT INTO admin_users (user_id, email) VALUES ($1, 'or@example.org')`, [ADMIN_ID]);
  });

  const FACTS_INSERT = `
    INSERT INTO property_appraisal_facts (
      property_id, source_document_id, extractor, extractor_version,
      occupancy, floor, building_floors, registered_area_sqm, gross_area_sqm, aspects,
      has_mortgage, checks, extras, field_sources
    ) VALUES ($1, $2, 'bobo-manual', $3, 'vacant', 1, 5, 98.4, 105, ARRAY['south', 'west'],
      false, $4, $5, $6)
    RETURNING id`;

  const goodChecks = [
    { group: 'finish', label: 'ריצוף גרניט פורצלן', status: 'yes', page: 6 },
    { group: 'finish', label: 'מזגן מרכזי', status: 'no' },
    { label: 'גישה לנכים', status: 'unknown' },
  ];
  const goodExtras = [{ group: 'legal', label: 'חלק ברכוש המשותף', value: '24/440', page: 13 }];

  async function insertFacts(
    client: pg.PoolClient | pg.Pool,
    propertyId: string,
    documentId: string,
    options: { version?: string; checks?: unknown; extras?: unknown; sources?: unknown } = {},
  ): Promise<string> {
    const result = await client.query<{ id: string }>(FACTS_INSERT, [
      propertyId,
      documentId,
      options.version ?? 'v1',
      JSON.stringify(options.checks ?? goodChecks),
      JSON.stringify(options.extras ?? goodExtras),
      JSON.stringify(options.sources ?? { floor: 6, occupancy: 2 }),
    ]);
    return result.rows[0].id;
  }

  it('keeps the table private and exposes only the public view to anon', async () => {
    await expectRoleDenied('anon', 'SELECT 1 FROM property_appraisal_facts');
    await expectRoleDenied('service_role', 'DELETE FROM property_appraisal_facts');
    const privileges = await one<Record<string, boolean>>(`
      SELECT
        has_function_privilege('service_role', 'approve_property_appraisal_facts(uuid, text)', 'EXECUTE') AS service_approve,
        has_function_privilege('anon', 'approve_property_appraisal_facts(uuid, text)', 'EXECUTE') AS anon_approve,
        has_function_privilege('authenticated', 'approve_property_appraisal_facts(uuid, text)', 'EXECUTE') AS user_approve,
        has_table_privilege('anon', 'property_appraisal_facts_public', 'SELECT') AS anon_view
    `);
    assert.deepEqual(privileges, { service_approve: false, anon_approve: false, user_approve: true, anon_view: true });
    const propertyId = await insertProperty({ address: 'Facts private 1', status: 'active' });
    const documentId = await insertPhotoDocument(propertyId);
    await insertFacts(pool, propertyId, documentId);
    const outsider = await asUser(OUTSIDER_ID, (client) => client.query('SELECT 1 FROM property_appraisal_facts'));
    assert.equal(outsider.rowCount, 0);
    const admin = await asUser(ADMIN_ID, (client) => client.query('SELECT 1 FROM property_appraisal_facts'));
    assert.equal(admin.rowCount, 1);
  });

  it('validates the checks, extras, and field_sources shapes and the typed columns', async () => {
    const propertyId = await insertProperty({ address: 'Facts shape 2', status: 'active' });
    const documentId = await insertPhotoDocument(propertyId);
    const bad: Array<[string, Parameters<typeof insertFacts>[3]]> = [
      ['checks not an array', { checks: { label: 'x', status: 'yes' } }],
      ['bad status', { checks: [{ label: 'x', status: 'maybe' }] }],
      ['empty label', { checks: [{ label: ' ', status: 'yes' }] }],
      ['unknown key', { checks: [{ label: 'x', status: 'yes', note: 'n' }] }],
      ['page zero', { checks: [{ label: 'x', status: 'yes', page: 0 }] }],
      ['fractional page', { extras: [{ label: 'x', value: 'y', page: 1.5 }] }],
      ['extra without value', { extras: [{ label: 'x' }] }],
      ['numeric value', { extras: [{ label: 'x', value: 5 }] }],
      ['sources not object', { sources: [] }],
      ['bad source key', { sources: { 'Floor-1': 3 } }],
      ['source page string', { sources: { floor: '3' } }],
    ];
    for (const [name, options] of bad) {
      await expectPgCode(() => insertFacts(pool, propertyId, documentId, { ...options, version: name }), '23514');
    }
    await expectPgCode(
      () =>
        pool.query(
          `INSERT INTO property_appraisal_facts (property_id, source_document_id, extractor, extractor_version, floor, building_floors)
           VALUES ($1, $2, 'bobo-manual', 'floors', 6, 5)`,
          [propertyId, documentId],
        ),
      '23514',
    );
    await expectPgCode(
      () =>
        pool.query(
          `INSERT INTO property_appraisal_facts (property_id, source_document_id, extractor, extractor_version, aspects)
           VALUES ($1, $2, 'bobo-manual', 'aspects', ARRAY['up'])`,
          [propertyId, documentId],
        ),
      '23514',
    );
    // The source document must belong to the same property.
    const otherProperty = await insertProperty({ address: 'Facts shape other', status: 'active' });
    await expectPgCode(() => insertFacts(pool, otherProperty, documentId, { version: 'cross' }), '23503');
    await insertFacts(pool, propertyId, documentId);
  });

  it('lets service_role write pending rows but never decide', async () => {
    const propertyId = await insertProperty({ address: 'Facts guard 3', status: 'active' });
    const documentId = await insertPhotoDocument(propertyId);
    const factsId = await asService((client) => insertFacts(client, propertyId, documentId));
    await asService((client) =>
      client.query(`UPDATE property_appraisal_facts SET floor = 2 WHERE id = $1`, [factsId]),
    );
    await expectRoleDenied('service_role', `UPDATE property_appraisal_facts SET status = 'approved' WHERE id = $1`, [factsId]);
    await expectRoleDenied(
      'service_role',
      `INSERT INTO property_appraisal_facts (property_id, source_document_id, extractor, extractor_version, status, decided_at, decided_via)
       VALUES ($1, $2, 'x', 'v9', 'approved', now(), 'owner')`,
      [propertyId, documentId],
    );
    await expectRoleDenied('service_role', 'SELECT approve_property_appraisal_facts($1)', [factsId]);
    await expectPgCode(
      () => asUser(OUTSIDER_ID, (client) => client.query('SELECT approve_property_appraisal_facts($1)', [factsId])),
      '42501',
    );

    await asUser(ADMIN_ID, (client) => client.query('SELECT approve_property_appraisal_facts($1)', [factsId]));
    const decided = await one<{ status: string; decided_via: string; decided_by: string }>(
      'SELECT status, decided_via, decided_by FROM property_appraisal_facts WHERE id = $1',
      [factsId],
    );
    assert.deepEqual(decided, { status: 'approved', decided_via: 'admin', decided_by: ADMIN_ID });
    await expectRoleDenied('service_role', `UPDATE property_appraisal_facts SET floor = 3 WHERE id = $1`, [factsId]);
    const audit = await pool.query<{ action: string }>(
      `SELECT action FROM audit_log WHERE table_name = 'property_appraisal_facts' AND row_id = $1 ORDER BY at`,
      [factsId],
    );
    assert.deepEqual(audit.rows.map((row) => row.action), ['insert', 'update', 'status_change']);
  });

  it('publishes one approved row per active listing and supersedes the previous one', async () => {
    const propertyId = await insertProperty({ address: 'Facts public 4', status: 'active' });
    const documentId = await insertPhotoDocument(propertyId);
    const first = await insertFacts(pool, propertyId, documentId, { version: 'v1' });
    const second = await insertFacts(pool, propertyId, documentId, { version: 'v2' });

    let visible = await withRole('anon', (client) => client.query('SELECT * FROM property_appraisal_facts_public'));
    assert.equal(visible.rowCount, 0);

    await pool.query('SELECT approve_property_appraisal_facts($1)', [first]);
    visible = await withRole('anon', (client) => client.query('SELECT * FROM property_appraisal_facts_public'));
    assert.equal(visible.rowCount, 1);
    const row = visible.rows[0];
    assert.equal(row.occupancy, 'vacant');
    assert.equal(Number(row.registered_area_sqm), 98.4);
    assert.deepEqual(row.aspects, ['south', 'west']);
    assert.deepEqual(row.checks, goodChecks);
    assert.equal('source_document_id' in row, false);
    assert.equal('extractor' in row, false);

    await pool.query('SELECT approve_property_appraisal_facts($1)', [second]);
    const statuses = await pool.query<{ id: string; status: string }>(
      'SELECT id, status FROM property_appraisal_facts ORDER BY extractor_version',
    );
    assert.deepEqual(statuses.rows, [
      { id: first, status: 'superseded' },
      { id: second, status: 'approved' },
    ]);

    await pool.query(`UPDATE properties SET is_archived = true, archived_at = now() WHERE id = $1`, [propertyId]);
    visible = await withRole('anon', (client) => client.query('SELECT * FROM property_appraisal_facts_public'));
    assert.equal(visible.rowCount, 0);
    await pool.query(`UPDATE properties SET is_archived = false, archived_at = NULL WHERE id = $1`, [propertyId]);

    await pool.query(`SELECT reject_property_appraisal_facts($1, 'wrong floor')`, [second]);
    visible = await withRole('anon', (client) => client.query('SELECT * FROM property_appraisal_facts_public'));
    assert.equal(visible.rowCount, 0);
    await expectPgCode(() => pool.query(`SELECT reject_property_appraisal_facts($1, ' ')`, [second]), '22023');
    await expectPgCode(
      () => pool.query('SELECT approve_property_appraisal_facts($1)', ['00000000-0000-4000-8000-000000000000']),
      'P0002',
    );
  });

  it('lets the pipeline publish a validated row in one step', async () => {
    const privileges = await one<Record<string, boolean>>(`
      SELECT
        has_function_privilege('service_role', 'publish_property_appraisal_facts(uuid)', 'EXECUTE') AS service_publish,
        has_function_privilege('anon', 'publish_property_appraisal_facts(uuid)', 'EXECUTE') AS anon_publish,
        has_function_privilege('authenticated', 'publish_property_appraisal_facts(uuid)', 'EXECUTE') AS user_publish
    `);
    assert.deepEqual(privileges, { service_publish: true, anon_publish: false, user_publish: false });

    const propertyId = await insertProperty({ address: 'Facts publish 5', status: 'active' });
    const documentId = await insertPhotoDocument(propertyId);
    const publish = (client: pg.PoolClient, id: string) =>
      client.query<{ id: string }>('SELECT publish_property_appraisal_facts($1) AS id', [id]);

    const first = await asService((client) => insertFacts(client, propertyId, documentId, { version: 'v1' }));
    await asService((client) => publish(client, first));
    const row = await one<{ status: string; decided_via: string; decided_by: string | null }>(
      'SELECT status, decided_via, decided_by FROM property_appraisal_facts WHERE id = $1',
      [first],
    );
    assert.deepEqual(row, { status: 'approved', decided_via: 'auto', decided_by: null });
    let visible = await withRole('anon', (client) => client.query('SELECT 1 FROM property_appraisal_facts_public'));
    assert.equal(visible.rowCount, 1);

    // A published row cannot be published again or edited by the pipeline.
    await expectPgCode(() => asService((client) => publish(client, first)), '55000');
    await expectRoleDenied('service_role', `UPDATE property_appraisal_facts SET floor = 4 WHERE id = $1`, [first]);

    // A new extraction supersedes the published row.
    const second = await asService((client) => insertFacts(client, propertyId, documentId, { version: 'v2' }));
    await asService((client) => publish(client, second));
    const statuses = await pool.query<{ id: string; status: string }>(
      'SELECT id, status FROM property_appraisal_facts ORDER BY extractor_version',
    );
    assert.deepEqual(statuses.rows, [
      { id: first, status: 'superseded' },
      { id: second, status: 'approved' },
    ]);
    visible = await withRole('anon', (client) => client.query('SELECT 1 FROM property_appraisal_facts_public'));
    assert.equal(visible.rowCount, 1);

    // The owner can still pull it off the site.
    await pool.query(`SELECT reject_property_appraisal_facts($1, 'wrong occupancy')`, [second]);
    visible = await withRole('anon', (client) => client.query('SELECT 1 FROM property_appraisal_facts_public'));
    assert.equal(visible.rowCount, 0);
    await expectPgCode(
      () => asService((client) => publish(client, '00000000-0000-4000-8000-000000000000')),
      'P0002',
    );
  });
});

/** Like withRole, but commits, so the next query sees the effect. */
async function committedAs<T>(
  role: 'anon' | 'authenticated' | 'service_role',
  run: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role })]);
    await client.query(`SET LOCAL ROLE ${role}`);
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

describe('alert signups (020)', { concurrency: 1 }, () => {
  beforeEach(async () => {
    await pool.query(`
      TRUNCATE alerts, subscriber_preferences, properties, subscribers, receivers, areas
      RESTART IDENTITY CASCADE
    `);
  });

  const SUBSCRIBE = `SELECT subscribe_to_alerts(
    p_email => $1, p_area_ids => $2::uuid[], p_consent_version => 'alerts-v1',
    p_name => $3, p_property_type => $4::property_type, p_min_price => $5, p_max_price => $6)`;

  async function subscribe(email: string, areaIds: string[], name: string | null = null): Promise<void> {
    await committedAs('anon', (client) => client.query(SUBSCRIBE, [email, areaIds, name, null, null, null]));
  }

  async function subscriberRow(email: string) {
    return one<{
      id: string;
      email: string;
      name: string | null;
      subscription_status: string;
      email_confirmed_at: Date | null;
      consent_version: string | null;
      consented_at: Date | null;
      unsubscribe_token: string;
      confirm_token_hash: Buffer | null;
    }>(
      `SELECT id, email, name, subscription_status::text AS subscription_status, email_confirmed_at,
              consent_version, consented_at, unsubscribe_token, confirm_token_hash
       FROM subscribers WHERE lower(email) = lower($1)`,
      [email],
    );
  }

  async function areasOf(subscriberId: string): Promise<string[]> {
    const result = await pool.query<{ area_id: string }>(
      'SELECT area_id FROM subscriber_preferences WHERE subscriber_id = $1 ORDER BY area_id',
      [subscriberId],
    );
    return result.rows.map((row) => row.area_id);
  }

  it('stores an unconfirmed subscriber with consent and one preference per city', async () => {
    const haifa = await insertArea('חיפה');
    const acre = await insertArea('עכו');
    await subscribe('  Buyer@Example.com ', [haifa, acre, haifa]);

    const row = await subscriberRow('buyer@example.com');
    assert.equal(row.email, 'buyer@example.com');
    assert.equal(row.name, null);
    assert.equal(row.subscription_status, 'active');
    assert.equal(row.email_confirmed_at, null);
    assert.equal(row.consent_version, 'alerts-v1');
    assert.ok(row.consented_at);
    assert.ok(row.unsubscribe_token);
    assert.deepEqual(await areasOf(row.id), [haifa, acre].sort());
  });

  it('rejects bad input with 22023 and stores nothing', async () => {
    const haifa = await insertArea('חיפה');
    const cases: Array<[string, unknown[]]> = [
      ['not-an-email', [[haifa], null, null, null, null]],
      ['a@b.co', [[], null, null, null, null]],
      ['a@b.co', [['00000000-0000-4000-8000-000000000000'], null, null, null, null]],
      ['a@b.co', [[haifa], null, null, 500, 100]],
    ];
    for (const [email, rest] of cases) {
      await withRole('anon', async (client) => {
        await expectPgCode(() => client.query(SUBSCRIBE, [email, ...rest]), '22023');
      });
    }
    await withRole('anon', async (client) => {
      await expectPgCode(
        () => client.query(`SELECT subscribe_to_alerts('a@b.co', $1::uuid[], '  ')`, [[haifa]]),
        '22023',
      );
    });
    assert.equal((await pool.query('SELECT 1 FROM subscribers')).rowCount, 0);
  });

  it('answers the same for a known address and never changes a confirmed one', async () => {
    const haifa = await insertArea('חיפה');
    const acre = await insertArea('עכו');
    await subscribe('buyer@example.com', [haifa], 'Dana');
    const first = await subscriberRow('buyer@example.com');

    // Not confirmed yet: a second signup replaces the cities.
    await subscribe('BUYER@example.com', [acre]);
    assert.deepEqual(await areasOf(first.id), [acre]);
    assert.equal((await subscriberRow('buyer@example.com')).name, 'Dana');

    // Confirmed: a signup with the same address changes nothing and does not fail.
    await pool.query('UPDATE subscribers SET email_confirmed_at = now() WHERE id = $1', [first.id]);
    await subscribe('buyer@example.com', [haifa]);
    assert.deepEqual(await areasOf(first.id), [acre]);
    assert.equal((await pool.query('SELECT 1 FROM subscribers')).rowCount, 1);
  });

  it('issues one confirmation token a day, confirms with it once, and stores only its hash', async () => {
    const haifa = await insertArea('חיפה');
    await subscribe('buyer@example.com', [haifa]);
    const { id } = await subscriberRow('buyer@example.com');

    await expectRoleDenied('anon', 'SELECT issue_subscriber_confirmation($1)', [id]);
    const token = await committedAs('service_role', async (client) => {
      const result = await client.query<{ token: string | null }>(
        'SELECT issue_subscriber_confirmation($1) AS token',
        [id],
      );
      return result.rows[0]?.token ?? null;
    });
    assert.match(token ?? '', /^[0-9a-f]{64}$/);
    const stored = await subscriberRow('buyer@example.com');
    assert.ok(stored.confirm_token_hash);
    assert.notEqual(stored.confirm_token_hash?.toString('hex'), token);

    const again = await committedAs('service_role', (client) =>
      client.query<{ token: string | null }>('SELECT issue_subscriber_confirmation($1) AS token', [id]),
    );
    assert.equal(again.rows[0]?.token, null);

    const confirm = (value: string) =>
      committedAs('anon', async (client) => {
        const result = await client.query<{ ok: boolean }>('SELECT confirm_subscription($1) AS ok', [value]);
        return result.rows[0]?.ok;
      });
    assert.equal(await confirm('f'.repeat(64)), false);
    assert.equal(await confirm('not a token'), false);
    assert.equal(await confirm(token ?? ''), true);
    assert.equal(await confirm(token ?? ''), false);

    const confirmed = await subscriberRow('buyer@example.com');
    assert.ok(confirmed.email_confirmed_at);
    assert.equal(confirmed.confirm_token_hash, null);
  });

  it('refuses an expired confirmation token', async () => {
    const haifa = await insertArea('חיפה');
    await subscribe('buyer@example.com', [haifa]);
    const { id } = await subscriberRow('buyer@example.com');
    const token = (await one<{ token: string }>('SELECT issue_subscriber_confirmation($1) AS token', [id])).token;
    await pool.query(
      `UPDATE subscribers SET confirm_token_expires_at = now() - interval '1 minute' WHERE id = $1`,
      [id],
    );
    const result = await committedAs('anon', (client) =>
      client.query<{ ok: boolean }>('SELECT confirm_subscription($1) AS ok', [token]),
    );
    assert.equal(result.rows[0]?.ok, false);
  });

  it('creates alerts only for confirmed, active subscribers', async () => {
    const haifa = await insertArea('חיפה');
    await subscribe('pending@example.com', [haifa]);
    await subscribe('confirmed@example.com', [haifa]);
    const confirmed = await subscriberRow('confirmed@example.com');
    await pool.query('UPDATE subscribers SET email_confirmed_at = now() WHERE id = $1', [confirmed.id]);

    const propertyId = await insertProperty({ address: 'הנשיא 1, חיפה', city: 'חיפה', areaId: haifa, status: 'active' });
    const alerts = await pool.query<{ subscriber_id: string }>(
      'SELECT subscriber_id FROM alerts WHERE property_id = $1',
      [propertyId],
    );
    assert.deepEqual(alerts.rows.map((row) => row.subscriber_id), [confirmed.id]);
  });

  it('unsubscribes with the token, stops alerts, and needs a new confirmation to come back', async () => {
    const haifa = await insertArea('חיפה');
    await subscribe('buyer@example.com', [haifa]);
    const row = await subscriberRow('buyer@example.com');
    await pool.query('UPDATE subscribers SET email_confirmed_at = now() WHERE id = $1', [row.id]);

    const unsubscribe = (token: string) =>
      committedAs('anon', async (client) => {
        const result = await client.query<{ ok: boolean }>('SELECT unsubscribe_alerts($1) AS ok', [token]);
        return result.rows[0]?.ok;
      });
    assert.equal(await unsubscribe('00000000-0000-4000-8000-000000000000'), false);
    assert.equal(await unsubscribe(row.unsubscribe_token), true);
    assert.equal(await unsubscribe(row.unsubscribe_token), true);
    assert.equal((await subscriberRow('buyer@example.com')).subscription_status, 'cancelled');

    await insertProperty({ address: 'הנשיא 2, חיפה', city: 'חיפה', areaId: haifa, status: 'active' });
    assert.equal((await pool.query('SELECT 1 FROM alerts')).rowCount, 0);

    await subscribe('buyer@example.com', [haifa]);
    const back = await subscriberRow('buyer@example.com');
    assert.equal(back.subscription_status, 'active');
    assert.equal(back.email_confirmed_at, null);
  });

  it('keeps subscribers unreadable and unwritable for anon', async () => {
    await expectRoleDenied('anon', 'SELECT unsubscribe_token FROM subscribers');
    await expectRoleDenied('anon', `INSERT INTO subscribers (email) VALUES ('x@example.com')`);
    await expectRoleDenied('authenticated', `INSERT INTO subscribers (email) VALUES ('x@example.com')`);
  });
});

describe('site events (021)', { concurrency: 1 }, () => {
  beforeEach(async () => {
    await pool.query(`
      TRUNCATE site_events, audit_log, admin_users, alerts, subscriber_preferences, properties,
        subscribers, receivers, areas
      RESTART IDENTITY CASCADE
    `);
    await pool.query(`INSERT INTO admin_users (user_id, email) VALUES ($1, 'or@example.org')`, [ADMIN_ID]);
  });

  const TRACK = 'SELECT track_site_event($1, $2::uuid, $3, $4)';

  it('records events about public listings and drops events about hidden ones', async () => {
    const active = await insertProperty({ address: 'Public 1', status: 'active' });
    const pending = await insertProperty({ address: 'Pending 2', status: 'pending_approval' });

    await committedAs('anon', async (client) => {
      await client.query(TRACK, ['property_view', active, `/properties/${active}`, 'Google.com']);
      await client.query(TRACK, ['contact_email_click', active, null, null]);
      await client.query(TRACK, ['property_view', pending, null, null]);
      await client.query(TRACK, ['property_view', '00000000-0000-4000-8000-000000000000', null, null]);
      await client.query(TRACK, ['alert_signup', null, '/alerts', null]);
    });

    const rows = await pool.query<{ event: string; property_id: string | null; referrer_host: string | null }>(
      'SELECT event, property_id, referrer_host FROM site_events ORDER BY id',
    );
    assert.deepEqual(rows.rows, [
      { event: 'property_view', property_id: active, referrer_host: 'google.com' },
      { event: 'contact_email_click', property_id: active, referrer_host: null },
      { event: 'alert_signup', property_id: null, referrer_host: null },
    ]);
  });

  it('rejects unknown events and malformed values with 22023', async () => {
    const active = await insertProperty({ address: 'Public 1', status: 'active' });
    const bad: unknown[][] = [
      ['made_up', null, null, null],
      ['property_view', null, null, null],
      ['alert_signup', active, null, null],
      ['alert_signup', null, null, 'https://evil.example/path'],
    ];
    for (const params of bad) {
      await withRole('anon', async (client) => {
        await expectPgCode(() => client.query(TRACK, params), '22023');
      });
    }
  });

  it('lets only admins, service_role, and the owner read events and daily counts', async () => {
    const active = await insertProperty({ address: 'Public 1', status: 'active' });
    await one('SELECT track_site_event($1, $2)', ['contact_phone_click', active]);

    await expectRoleDenied('anon', 'SELECT * FROM site_events');
    await expectRoleDenied('anon', 'SELECT * FROM site_event_daily');
    await expectRoleDenied('anon', `INSERT INTO site_events (event) VALUES ('alert_signup')`);
    await expectRoleDenied('service_role', `INSERT INTO site_events (event) VALUES ('alert_signup')`);

    const outsider = await asUser('22222222-2222-4222-8222-222222222222', (client) =>
      client.query('SELECT * FROM site_event_daily'),
    );
    assert.equal(outsider.rowCount, 0);

    const admin = await asUser(ADMIN_ID, (client) =>
      client.query<{ event: string; law_firm: string; events: number }>(
        'SELECT event, law_firm, events FROM site_event_daily',
      ),
    );
    assert.deepEqual(admin.rows, [{ event: 'contact_phone_click', law_firm: 'Example Law', events: 1 }]);

    const service = await committedAs('service_role', (client) => client.query('SELECT id FROM site_events'));
    assert.equal(service.rowCount, 1);
  });
});

describe('alert frequency and outbox (022)', { concurrency: 1 }, () => {
  beforeEach(async () => {
    await pool.query(`
      TRUNCATE alerts, subscriber_preferences, properties, subscribers, receivers, areas
      RESTART IDENTITY CASCADE
    `);
  });

  async function confirmedSubscriber(email: string, areaId: string, frequency: string, lastSent: string | null = null) {
    await committedAs('anon', (client) =>
      client.query(
        `SELECT subscribe_to_alerts(p_email => $1, p_area_ids => ARRAY[$2]::uuid[],
           p_consent_version => 'alerts-v1', p_frequency => $3::alert_frequency)`,
        [email, areaId, frequency],
      ),
    );
    const row = await one<{ id: string }>(
      `UPDATE subscribers SET email_confirmed_at = now(), last_alert_email_at = $2
       WHERE email = $1 RETURNING id`,
      [email, lastSent],
    );
    return row.id;
  }

  async function outbox(now: string) {
    const result = await pool.query<{ email: string; alert_ids: string[]; listings: Array<{ address: string }> }>(
      'SELECT email, alert_ids, listings FROM alert_outbox($1) ORDER BY email',
      [now],
    );
    return result.rows;
  }

  it('stores the chosen frequency, immediate by default', async () => {
    const haifa = await insertArea('חיפה');
    await committedAs('anon', (client) =>
      client.query(`SELECT subscribe_to_alerts('a@example.com', ARRAY[$1]::uuid[], 'alerts-v1')`, [haifa]),
    );
    await confirmedSubscriber('w@example.com', haifa, 'weekly');
    const rows = await pool.query<{ email: string; alert_frequency: string }>(
      'SELECT email, alert_frequency::text AS alert_frequency FROM subscribers ORDER BY email',
    );
    assert.deepEqual(rows.rows, [
      { email: 'a@example.com', alert_frequency: 'immediate' },
      { email: 'w@example.com', alert_frequency: 'weekly' },
    ]);
    await withRole('anon', async (client) => {
      await expectPgCode(
        () => client.query(`SELECT subscribe_to_alerts('b@example.com', ARRAY[$1]::uuid[], 'v1', p_frequency => 'hourly')`, [haifa]),
        '22P02',
      );
    });
  });

  it('puts due subscribers in the outbox, one email each, by frequency', async () => {
    const haifa = await insertArea('חיפה');
    await confirmedSubscriber('immediate@example.com', haifa, 'immediate', '2026-11-10T07:00:00Z');
    await confirmedSubscriber('daily-today@example.com', haifa, 'daily', '2026-11-10T06:00:00Z');
    await confirmedSubscriber('daily-yesterday@example.com', haifa, 'daily', '2026-11-09T21:00:00Z');
    await confirmedSubscriber('daily-after-midnight@example.com', haifa, 'daily', '2026-11-09T22:30:00Z');
    await confirmedSubscriber('weekly-recent@example.com', haifa, 'weekly', '2026-11-06T09:00:00Z');
    await confirmedSubscriber('weekly-old@example.com', haifa, 'weekly', '2026-11-03T09:00:00Z');
    await insertProperty({ address: 'הנשיא 1', city: 'חיפה', areaId: haifa, status: 'active' });
    await insertProperty({ address: 'הנשיא 2', city: 'חיפה', areaId: haifa, status: 'active' });

    // Israel is UTC+2 in November. 10/11 08:00 UTC is 10:00 in Israel; 21:00 UTC on
    // 9/11 was 23:00 on 9/11 there (yesterday), and 22:30 UTC was 00:30 on 10/11 (today).
    const due = await outbox('2026-11-10T08:00:00Z');
    assert.deepEqual(
      due.map((row) => row.email),
      ['daily-yesterday@example.com', 'immediate@example.com', 'weekly-old@example.com'],
    );
    const immediate = due.find((row) => row.email === 'immediate@example.com');
    assert.equal(immediate?.alert_ids.length, 2);
    assert.deepEqual(immediate?.listings.map((listing) => listing.address).sort(), ['הנשיא 1', 'הנשיא 2']);
  });

  it('leaves out unconfirmed subscribers and listings that are no longer public', async () => {
    const haifa = await insertArea('חיפה');
    await confirmedSubscriber('buyer@example.com', haifa, 'immediate');
    const gone = await insertProperty({ address: 'הנשיא 3', city: 'חיפה', areaId: haifa, status: 'active' });
    await pool.query(`UPDATE properties SET is_archived = true, archived_at = now() WHERE id = $1`, [gone]);
    assert.deepEqual(await outbox(new Date().toISOString()), []);
  });

  it('marks alerts sent, moves the subscriber clock, and retries a failure twice', async () => {
    const haifa = await insertArea('חיפה');
    const buyer = await confirmedSubscriber('buyer@example.com', haifa, 'daily');
    await insertProperty({ address: 'הנשיא 1', city: 'חיפה', areaId: haifa, status: 'active' });
    await insertProperty({ address: 'הנשיא 2', city: 'חיפה', areaId: haifa, status: 'active' });
    const [first, second] = (await pool.query<{ id: string }>('SELECT id FROM alerts ORDER BY created_at, id')).rows.map((row) => row.id);

    for (const role of ['anon', 'authenticated'] as const) {
      await expectRoleDenied(role, 'SELECT mark_alerts_sent($1::uuid[])', [[first]]);
      await expectRoleDenied(role, `SELECT mark_alerts_failed($1::uuid[], 'x')`, [[first]]);
      await expectRoleDenied(role, 'SELECT * FROM alert_outbox()');
      await expectRoleDenied(role, 'SELECT * FROM confirmation_outbox()');
      await expectRoleDenied(role, 'SELECT issue_subscriber_confirmation($1)', [buyer]);
    }

    const sent = await committedAs('service_role', (client) =>
      client.query<{ count: number }>(`SELECT mark_alerts_sent($1::uuid[], '2026-11-10T08:00:00Z') AS count`, [[first]]),
    );
    assert.equal(sent.rows[0]?.count, 1);
    const clock = await one<{ last_alert_email_at: Date }>('SELECT last_alert_email_at FROM subscribers WHERE id = $1', [buyer]);
    assert.equal(clock.last_alert_email_at.toISOString(), '2026-11-10T08:00:00.000Z');
    assert.equal((await outbox('2026-11-10T09:00:00Z')).length, 0);
    assert.equal((await outbox('2026-11-11T08:00:00Z')).length, 1);

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await one(`SELECT mark_alerts_failed($1::uuid[], 'bounced')`, [[second]]);
    }
    const failed = await one<{ status: string; attempts: number; last_error: string }>(
      'SELECT status::text AS status, attempts, last_error FROM alerts WHERE id = $1',
      [second],
    );
    assert.deepEqual(failed, { status: 'failed', attempts: 3, last_error: 'bounced' });
  });

  it('builds the outbox for the bots: confirmations issue a token, a dry run writes nothing', async () => {
    const haifa = await insertArea('חיפה');
    await committedAs('anon', (client) =>
      client.query(`SELECT subscribe_to_alerts('new@example.com', ARRAY[$1]::uuid[], 'alerts-v1')`, [haifa]),
    );
    await confirmedSubscriber('buyer@example.com', haifa, 'immediate');
    await insertProperty({ address: 'הנשיא 1', city: 'חיפה', areaId: haifa, status: 'active' });

    const dry = await buildOutbox(url, { site: 'https://example.org', dryRun: true, limit: 10 });
    assert.equal(dry.confirmations.length, 1);
    assert.ok(dry.confirmations[0]?.email.body.includes('/alerts/confirm?token=<token>'));
    assert.equal(dry.alerts.length, 1);
    assert.equal(dry.alerts[0]?.email.to, 'buyer@example.com');
    assert.equal(
      (await one<{ sent: Date | null }>(`SELECT confirmation_sent_at AS sent FROM subscribers WHERE email = 'new@example.com'`)).sent,
      null,
    );

    const real = await buildOutbox(url, { site: 'https://example.org', dryRun: false, limit: 10 });
    const link = real.confirmations[0]?.email.body.match(/token=([0-9a-f]{64})/)?.[1];
    assert.ok(link);
    const again = await buildOutbox(url, { site: 'https://example.org', dryRun: false, limit: 10 });
    assert.equal(again.confirmations.length, 0);
    const confirmed = await committedAs('anon', (client) =>
      client.query<{ ok: boolean }>('SELECT confirm_subscription($1) AS ok', [link]),
    );
    assert.equal(confirmed.rows[0]?.ok, true);
  });
});

describe('user accounts (025)', { concurrency: 1 }, () => {
  const DANA = 'aaaaaaaa-0000-4000-8000-000000000001';
  const YOSSI = 'bbbbbbbb-0000-4000-8000-000000000002';
  const MALLORY = 'cccccccc-0000-4000-8000-000000000003';

  before(async () => {
    await pool.query(`
      DO $$
      BEGIN
        IF to_regclass('auth.users') IS NOT NULL THEN
          RETURN;
        END IF;
        CREATE SCHEMA auth;
        COMMENT ON SCHEMA auth IS '${AUTH_STUB_MARKER}';
        CREATE TABLE auth.users (
          id uuid PRIMARY KEY,
          email text,
          email_confirmed_at timestamptz
        );
        -- As on Supabase: the API roles may use the schema, but cannot read auth.users.
        GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
      END $$;
    `);
  });

  after(async () => {
    await dropAuthStub(url);
  });

  beforeEach(async () => {
    await pool.query(`
      TRUNCATE property_follows, property_updates, user_favorites, profiles, alerts,
        subscriber_preferences, properties, subscribers, receivers, areas
      RESTART IDENTITY CASCADE
    `);
    await pool.query('DELETE FROM auth.users WHERE id = ANY ($1::uuid[])', [[DANA, YOSSI, MALLORY]]);
  });

  /**
   * A signed-in website user: the auth.users row (email confirmed unless
   * `confirmed: false`), then role authenticated with the uid as sub and the
   * email claim. `claimEmail` overrides the JWT email claim. Commits.
   */
  async function asAccount<T>(
    userId: string,
    email: string,
    run: (client: pg.PoolClient) => Promise<T>,
    options: { confirmed?: boolean; claimEmail?: string } = {},
  ): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO auth.users (id, email, email_confirmed_at)
         VALUES ($1, $2, CASE WHEN $3 THEN now() END)
         ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, email_confirmed_at = EXCLUDED.email_confirmed_at`,
        [userId, email, options.confirmed ?? true],
      );
      const claimEmail = options.claimEmail ?? email;
      await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ role: 'authenticated', sub: userId, email: claimEmail }),
      ]);
      await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      await client.query('SET LOCAL ROLE authenticated');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  const SAVE_ALERTS = `SELECT save_my_alerts($1::uuid[], $2::alert_frequency, 'alerts-v1')`;

  it('keeps a profile per user, written only through the functions, with no phone', async () => {
    await asAccount(DANA, 'Dana@Example.com', (c) => c.query(`SELECT save_my_profile('דנה')`));
    await asAccount(YOSSI, 'yossi@example.com', (c) => c.query('SELECT ensure_my_profile()'));

    const own = await asAccount(DANA, 'dana@example.com', (c) => c.query('SELECT user_id, email, full_name FROM profiles'));
    assert.deepEqual(own.rows, [{ user_id: DANA, email: 'dana@example.com', full_name: 'דנה' }]);

    // Policy: no phone numbers. Neither the table nor the function takes one.
    const phoneColumns = await pool.query(
      `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name ILIKE '%phone%'`,
    );
    assert.equal(phoneColumns.rowCount, 0);
    assert.equal((await one<{ p: string | null }>(`SELECT to_regprocedure('save_my_profile(text, text)')::text AS p`)).p, null);

    await asAccount(DANA, 'dana@example.com', (c) =>
      expectPgCode(() => c.query(`SELECT save_my_profile(repeat('x', 201))`), '22023'),
    );
    await asAccount(DANA, 'dana@example.com', (c) =>
      expectPgCode(() => c.query(`UPDATE profiles SET full_name = 'x'`), '42501'),
    );
    await expectRoleDenied('anon', 'SELECT * FROM profiles');
    await expectRoleDenied('anon', 'SELECT ensure_my_profile()');
  });

  it('saves account alerts confirmed at once and claims an anonymous signup with the same email', async () => {
    const haifa = await insertArea('חיפה');
    const acre = await insertArea('עכו');
    await committedAs('anon', (c) =>
      c.query(`SELECT subscribe_to_alerts('dana@example.com', ARRAY[$1]::uuid[], 'alerts-v1')`, [haifa]),
    );

    const before = await asAccount(DANA, 'dana@example.com', (c) => c.query('SELECT * FROM my_alerts()'));
    assert.equal(before.rows[0]?.confirmed, false);
    assert.deepEqual(before.rows[0]?.area_ids, [haifa]);

    await asAccount(DANA, 'dana@example.com', (c) => c.query(SAVE_ALERTS, [[acre], 'daily']));
    const row = await one<{ user_id: string; confirmed: boolean; alert_frequency: string; n: string }>(
      `SELECT user_id, email_confirmed_at IS NOT NULL AS confirmed, alert_frequency::text AS alert_frequency,
              (SELECT count(*) FROM subscribers) AS n
       FROM subscribers`,
    );
    assert.deepEqual(row, { user_id: DANA, confirmed: true, alert_frequency: 'daily', n: '1' });
    const after = await asAccount(DANA, 'dana@example.com', (c) => c.query('SELECT * FROM my_alerts()'));
    assert.deepEqual(after.rows[0]?.area_ids, [acre]);

    // A listing in Acre now alerts Dana without any confirmation email.
    await insertProperty({ address: 'העצמאות 1', city: 'עכו', areaId: acre, status: 'active' });
    assert.equal((await pool.query('SELECT 1 FROM alerts')).rowCount, 1);

    await asAccount(DANA, 'dana@example.com', (c) => c.query('SELECT stop_my_alerts()'));
    assert.equal((await one<{ s: string }>('SELECT subscription_status::text AS s FROM subscribers')).s, 'cancelled');

    // Another account cannot take over Dana's subscription by email.
    await asAccount(YOSSI, 'yossi@example.com', async (c) => {
      assert.equal((await c.query('SELECT * FROM my_alerts()')).rowCount, 0);
    });
    await expectRoleDenied('anon', 'SELECT * FROM my_alerts()');
  });

  it('refuses account alerts without a city, consent, or sign-in', async () => {
    await asAccount(DANA, 'dana@example.com', (c) =>
      expectPgCode(() => c.query(SAVE_ALERTS, [[], 'immediate']), '22023'),
    );
    await asAccount(DANA, 'dana@example.com', (c) =>
      expectPgCode(() => c.query(`SELECT save_my_alerts(ARRAY[gen_random_uuid()], 'weekly', 'alerts-v1')`), '22023'),
    );
    await withRole('authenticated', async (c) => {
      await expectPgCode(() => c.query(`SELECT stop_my_alerts()`), '42501');
    });
  });

  it('trusts only a confirmed email: an unconfirmed signup cannot read, claim, or cancel a subscription by email', async () => {
    const haifa = await insertArea('חיפה');
    const acre = await insertArea('עכו');
    await committedAs('anon', (c) =>
      c.query(`SELECT subscribe_to_alerts('dana@example.com', ARRAY[$1]::uuid[], 'alerts-v1')`, [haifa]),
    );
    const unconfirmed = { confirmed: false };

    // Mallory signs up with Dana's address and never confirms it.
    await asAccount(MALLORY, 'dana@example.com', async (c) => {
      assert.equal((await c.query('SELECT request_user_email() AS e')).rows[0]?.e, null);
      assert.equal((await c.query('SELECT * FROM my_alerts()')).rowCount, 0);
    }, unconfirmed);
    await asAccount(MALLORY, 'dana@example.com', (c) => expectPgCode(() => c.query(SAVE_ALERTS, [[acre], 'daily']), '42501'), unconfirmed);
    await asAccount(MALLORY, 'dana@example.com', (c) => expectPgCode(() => c.query('SELECT ensure_my_profile()'), '42501'), unconfirmed);
    await asAccount(MALLORY, 'dana@example.com', (c) => c.query('SELECT stop_my_alerts()'), unconfirmed);

    // A confirmed account cannot borrow Dana's address through the JWT claim either.
    await asAccount(MALLORY, 'mallory@example.com', async (c) => {
      assert.equal((await c.query('SELECT request_user_email() AS e')).rows[0]?.e, 'mallory@example.com');
      assert.equal((await c.query('SELECT * FROM my_alerts()')).rowCount, 0);
      await c.query('SELECT stop_my_alerts()');
    }, { claimEmail: 'dana@example.com' });

    const row = await one<{ user_id: string | null; status: string; confirmed: boolean; areas: string[] }>(
      `SELECT s.user_id, s.subscription_status::text AS status, s.email_confirmed_at IS NOT NULL AS confirmed,
              array(SELECT area_id::text FROM subscriber_preferences WHERE subscriber_id = s.id) AS areas
       FROM subscribers s`,
    );
    assert.deepEqual(row, { user_id: null, status: 'active', confirmed: false, areas: [haifa] });
    assert.equal((await pool.query('SELECT 1 FROM profiles')).rowCount, 0);

    // Dana, with her address confirmed, sees and claims her own signup.
    const mine = await asAccount(DANA, 'dana@example.com', (c) => c.query('SELECT * FROM my_alerts()'));
    assert.deepEqual(mine.rows[0]?.area_ids, [haifa]);
    await asAccount(DANA, 'dana@example.com', (c) => c.query(SAVE_ALERTS, [[acre], 'daily']));
    assert.equal((await one<{ user_id: string }>('SELECT user_id FROM subscribers')).user_id, DANA);
  });

  it('returns no email without a sign-in and keeps the property_updates sequence closed', async () => {
    await withRole('authenticated', async (c) => {
      assert.equal((await c.query('SELECT request_user_email() AS e')).rows[0]?.e, null);
    });
    for (const role of ['anon', 'authenticated']) {
      const privileges = await one<{ usage: boolean; sel: boolean; upd: boolean }>(
        `SELECT has_sequence_privilege($1, 'property_updates_id_seq', 'USAGE') AS usage,
                has_sequence_privilege($1, 'property_updates_id_seq', 'SELECT') AS sel,
                has_sequence_privilege($1, 'property_updates_id_seq', 'UPDATE') AS upd`,
        [role],
      );
      assert.deepEqual(privileges, { usage: false, sel: false, upd: false }, role);
    }
  });

  it('keeps favorites private to their owner', async () => {
    const listing = await insertProperty({ address: 'Fav 1', status: 'active' });
    await asAccount(DANA, 'dana@example.com', (c) =>
      c.query('INSERT INTO user_favorites (user_id, property_id) VALUES ($1, $2)', [DANA, listing]),
    );
    await asAccount(YOSSI, 'yossi@example.com', async (c) => {
      assert.equal((await c.query('SELECT 1 FROM user_favorites')).rowCount, 0);
    });
    await asAccount(YOSSI, 'yossi@example.com', (c) =>
      expectPgCode(
        () => c.query('INSERT INTO user_favorites (user_id, property_id) VALUES ($1, $2)', [DANA, listing]),
        '42501',
      ),
    );
    const mine = await asAccount(DANA, 'dana@example.com', (c) => c.query('SELECT property_id FROM user_favorites'));
    assert.deepEqual(mine.rows, [{ property_id: listing }]);
    await asAccount(DANA, 'dana@example.com', (c) => c.query('DELETE FROM user_favorites WHERE property_id = $1', [listing]));
    assert.equal((await pool.query('SELECT 1 FROM user_favorites')).rowCount, 0);
    await expectRoleDenied('anon', 'SELECT * FROM user_favorites');
  });

  it('logs changes on followed public listings and sends each one once', async () => {
    const listing = await insertProperty({ address: 'Follow 1', status: 'active', minPrice: 1_000_000, auctionAt: '2026-12-01T10:00:00Z' });
    const hidden = await insertProperty({ address: 'Hidden 2', status: 'pending_approval' });

    // A change before anyone follows is logged but is not sent to a later follower.
    await pool.query('UPDATE properties SET min_price = 990000 WHERE id = $1', [listing]);
    await asAccount(DANA, 'dana@example.com', async (c) => {
      await c.query('SELECT ensure_my_profile()');
      await c.query('INSERT INTO property_follows (user_id, property_id) VALUES ($1, $2)', [DANA, listing]);
    });
    await asAccount(DANA, 'dana@example.com', (c) =>
      expectPgCode(() => c.query('UPDATE property_follows SET last_sent_update_id = 0'), '42501'),
    );
    assert.equal((await pool.query('SELECT * FROM follow_outbox()')).rowCount, 0);

    await pool.query(`UPDATE properties SET auction_at = '2026-12-15T10:00:00Z', min_price = 900000 WHERE id = $1`, [listing]);
    await pool.query(`UPDATE properties SET min_price = 1 WHERE id = $1`, [hidden]);
    const due = await one<{ email: string; up_to_update_id: string; items: Array<{ changes: Record<string, { old: unknown; new: unknown }> }> }>(
      'SELECT email, up_to_update_id, items FROM follow_outbox()',
    );
    assert.equal(due.email, 'dana@example.com');
    assert.equal(due.items.length, 1);
    assert.deepEqual(Object.keys(due.items[0]?.changes ?? {}).sort(), ['auction_at', 'min_price']);
    assert.equal(Number(due.items[0]?.changes.min_price?.new), 900000);

    for (const role of ['anon', 'authenticated'] as const) {
      await expectRoleDenied(role, 'SELECT * FROM follow_outbox()');
      await expectRoleDenied(role, 'SELECT mark_follows_sent($1, 1)', [DANA]);
      await expectRoleDenied(role, 'SELECT * FROM property_updates');
    }
    await committedAs('service_role', (c) => c.query('SELECT mark_follows_sent($1, $2)', [DANA, due.up_to_update_id]));
    assert.equal((await pool.query('SELECT * FROM follow_outbox()')).rowCount, 0);

    // Closing the listing is one more update, and the bots' outbox turns it into an email.
    await pool.query(`UPDATE properties SET status = 'closed' WHERE id = $1`, [listing]);
    const closed = await one<{ items: Array<{ changes: Record<string, unknown> }> }>('SELECT items FROM follow_outbox()');
    assert.deepEqual(Object.keys(closed.items[0]?.changes ?? {}), ['status']);
    const outbox = await buildOutbox(url, { site: 'https://example.org', dryRun: true, limit: 10 });
    assert.equal(outbox.follows.length, 1);
    assert.equal(outbox.follows[0]?.user_id, DANA);
    assert.match(outbox.follows[0]?.email.body ?? '', /סטטוס: נסגר/);
  });
});

describe('regions and municipalities (026)', { concurrency: 1 }, () => {
  const TEL_AVIV_MUNI_ID = '11111111-1111-4111-8111-111111111111';
  const HERZLIYA_MUNI_ID = '22222222-2222-4222-8222-222222222222';

  beforeEach(async () => {
    await pool.query(`
      TRUNCATE alerts, subscriber_preferences, properties, subscribers, receivers, areas,
               municipalities, regions
      RESTART IDENTITY CASCADE
    `);
  });

  async function seedTestRegions(): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL search_path = public, extensions');
      await client.query(`
        INSERT INTO regions (id, name_he, sort_order, label_lat, label_lng, bbox)
        VALUES
          ('tel_aviv', 'תל אביב - יפו', 5, 32.08, 34.78, ARRAY[34.74, 32.03, 34.85, 32.14]::double precision[]),
          ('herzliya_ramat_hasharon', 'הרצליה + רמת השרון', 4, 32.16, 34.84, ARRAY[34.79, 32.11, 34.87, 32.20]::double precision[])
      `);
      // Two adjacent squares in WGS84:
      // Tel Aviv box: lng [34.75, 34.82], lat [32.04, 32.12]
      // Herzliya box: lng [34.79, 34.86], lat [32.13, 32.19]
      await client.query(
        `INSERT INTO municipalities (id, name_he, region_id, region_basis, geom, label_lat, label_lng)
         VALUES
           ($1, 'תל אביב - יפו', 'tel_aviv', 'split_below_municipal_level',
            ST_Multi(ST_GeomFromText('POLYGON((34.75 32.04, 34.82 32.04, 34.82 32.12, 34.75 32.12, 34.75 32.04))', 4326)),
            32.08, 34.78),
           ($2, 'הרצליה', 'herzliya_ramat_hasharon', 'region_mapping',
            ST_Multi(ST_GeomFromText('POLYGON((34.79 32.13, 34.86 32.13, 34.86 32.19, 34.79 32.19, 34.79 32.13))', 4326)),
            32.16, 34.82)`,
        [TEL_AVIV_MUNI_ID, HERZLIYA_MUNI_ID],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  it('creates PostGIS GiST index, public read RLS, and denies public writes', async () => {
    await seedTestRegions();

    const index = await one<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'municipalities_geom_gist_idx'`,
    );
    assert.match(index.indexdef, /gist/i);

    for (const role of ['anon', 'authenticated'] as const) {
      await withRole(role, async (client) => {
        const reg = await client.query<{ id: string }>('SELECT id FROM regions ORDER BY sort_order');
        assert.deepEqual(
          reg.rows.map((r) => r.id),
          ['herzliya_ramat_hasharon', 'tel_aviv'],
        );
        const munis = await client.query<{ id: string }>('SELECT id FROM municipalities ORDER BY name_he');
        assert.equal(munis.rowCount, 2);
      });
      await expectRoleDenied(role, `INSERT INTO regions (id, name_he) VALUES ('x', 'x')`);
      await expectRoleDenied(role, `DELETE FROM regions WHERE id = 'tel_aviv'`);
      await expectRoleDenied(role, `DELETE FROM municipalities WHERE id = $1`, [TEL_AVIV_MUNI_ID]);
    }
  });

  it('assigns region_id and municipality_id via ST_Covers and 2 km coastal fallback, and clears when null', async () => {
    await seedTestRegions();

    const propId = await insertProperty({ address: 'Rothschild 1', city: 'תל אביב-יפו', status: 'active' });

    // Inside Tel Aviv polygon
    await pool.query(`UPDATE properties SET lat = 32.08, lng = 34.78 WHERE id = $1`, [propId]);
    let assigned = await one<{ region_id: string | null; municipality_id: string | null }>(
      `SELECT region_id, municipality_id FROM properties_with_days_left WHERE id = $1`,
      [propId],
    );
    assert.deepEqual(assigned, { region_id: 'tel_aviv', municipality_id: TEL_AVIV_MUNI_ID });

    // Coastal/offshore point ~940m west of Tel Aviv boundary (34.75 -> 34.74 at lat 32.08)
    await pool.query(`UPDATE properties SET lat = 32.08, lng = 34.74 WHERE id = $1`, [propId]);
    assigned = await one<{ region_id: string | null; municipality_id: string | null }>(
      `SELECT region_id, municipality_id FROM properties WHERE id = $1`,
      [propId],
    );
    assert.deepEqual(assigned, { region_id: 'tel_aviv', municipality_id: TEL_AVIV_MUNI_ID });

    // Far point (>2km away) stays unassigned
    await pool.query(`UPDATE properties SET lat = 32.08, lng = 34.50 WHERE id = $1`, [propId]);
    assigned = await one<{ region_id: string | null; municipality_id: string | null }>(
      `SELECT region_id, municipality_id FROM properties WHERE id = $1`,
      [propId],
    );
    assert.deepEqual(assigned, { region_id: null, municipality_id: null });

    // Move to Herzliya, verify anon can read region_id/municipality_id on view and table
    await pool.query(`UPDATE properties SET lat = 32.16, lng = 34.82 WHERE id = $1`, [propId]);
    await withRole('anon', async (client) => {
      const fromView = await client.query<{ region_id: string; municipality_id: string }>(
        `SELECT region_id, municipality_id FROM properties_with_days_left WHERE id = $1`,
        [propId],
      );
      assert.deepEqual(fromView.rows[0], { region_id: 'herzliya_ramat_hasharon', municipality_id: HERZLIYA_MUNI_ID });
      const fromTable = await client.query<{ region_id: string; municipality_id: string }>(
        `SELECT region_id, municipality_id FROM properties WHERE id = $1`,
        [propId],
      );
      assert.deepEqual(fromTable.rows[0], { region_id: 'herzliya_ramat_hasharon', municipality_id: HERZLIYA_MUNI_ID });
    });

    // Clearing coordinates clears region_id and municipality_id
    await pool.query(`UPDATE properties SET lat = NULL, lng = NULL WHERE id = $1`, [propId]);
    assigned = await one<{ region_id: string | null; municipality_id: string | null }>(
      `SELECT region_id, municipality_id FROM properties WHERE id = $1`,
      [propId],
    );
    assert.deepEqual(assigned, { region_id: null, municipality_id: null });
  });

  it('pins region_id and municipality_id on reviewed listings against service_role updates', async () => {
    await seedTestRegions();
    const reviewedId = await insertProperty({ address: 'Reviewed 1', city: 'תל אביב-יפו', status: 'active' });
    await pool.query(
      `UPDATE properties SET lat = 32.08, lng = 34.78, reviewed_at = now(), reviewed_by = gen_random_uuid() WHERE id = $1`,
      [reviewedId],
    );

    await committedAs('service_role', (client) =>
      client.query(`UPDATE properties SET lat = 32.16, lng = 34.82 WHERE id = $1`, [reviewedId]),
    );
    const after = await one<{ lat: number; region_id: string; municipality_id: string }>(
      `SELECT lat, region_id, municipality_id FROM properties WHERE id = $1`,
      [reviewedId],
    );
    assert.deepEqual(after, { lat: 32.08, region_id: 'tel_aviv', municipality_id: TEL_AVIV_MUNI_ID });
  });

  it('allows subscriber_preferences with region_id only while still rejecting all-null target', async () => {
    await seedTestRegions();
    const subId = await insertSubscriber({ name: 'Dana', email: 'dana-region@example.com' });

    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, region_id) VALUES ($1, 'tel_aviv')`,
      [subId],
    );
    const pref = await one<{ area_id: string | null; address: string | null; region_id: string | null }>(
      `SELECT area_id, address, region_id FROM subscriber_preferences WHERE subscriber_id = $1`,
      [subId],
    );
    assert.deepEqual(pref, { area_id: null, address: null, region_id: 'tel_aviv' });

    await expectPgCode(
      () => pool.query(`INSERT INTO subscriber_preferences (subscriber_id) VALUES ($1)`, [subId]),
      '23514',
    );
  });
});


describe('alert regions (027)', { concurrency: 1 }, () => {
  const TEL_AVIV_MUNI_ID = '11111111-1111-4111-8111-111111111111';
  const HERZLIYA_MUNI_ID = '22222222-2222-4222-8222-222222222222';

  beforeEach(async () => {
    await pool.query(`
      TRUNCATE alerts, subscriber_preferences, properties, subscribers, receivers, areas,
               municipalities, regions
      RESTART IDENTITY CASCADE
    `);
  });

  async function seedTestRegions(): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL search_path = public, extensions');
      await client.query(`
        INSERT INTO regions (id, name_he, sort_order, label_lat, label_lng, bbox)
        VALUES
          ('tel_aviv', 'תל אביב - יפו', 5, 32.08, 34.78, ARRAY[34.74, 32.03, 34.85, 32.14]::double precision[]),
          ('herzliya_ramat_hasharon', 'הרצליה + רמת השרון', 4, 32.16, 34.84, ARRAY[34.79, 32.11, 34.87, 32.20]::double precision[])
      `);
      await client.query(
        `INSERT INTO municipalities (id, name_he, region_id, region_basis, geom, label_lat, label_lng)
         VALUES
           ($1, 'תל אביב - יפו', 'tel_aviv', 'split_below_municipal_level',
            ST_Multi(ST_GeomFromText('POLYGON((34.75 32.04, 34.82 32.04, 34.82 32.12, 34.75 32.12, 34.75 32.04))', 4326)),
            32.08, 34.78),
           ($2, 'הרצליה', 'herzliya_ramat_hasharon', 'region_mapping',
            ST_Multi(ST_GeomFromText('POLYGON((34.79 32.13, 34.86 32.13, 34.86 32.19, 34.79 32.19, 34.79 32.13))', 4326)),
            32.16, 34.82)`,
        [TEL_AVIV_MUNI_ID, HERZLIYA_MUNI_ID],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async function placedProperty(options: {
    address: string;
    city: string;
    lat: number;
    lng: number;
    minPrice?: number | null;
    propertyType?: string;
  }): Promise<string> {
    // Coordinates must be set before status becomes active, otherwise
    // properties_alert_on_active runs with a still-null region_id.
    const id = await insertProperty({
      address: options.address,
      city: options.city,
      status: 'new',
      minPrice: options.minPrice,
      propertyType: options.propertyType,
    });
    await pool.query(`UPDATE properties SET lat = $2, lng = $3 WHERE id = $1`, [id, options.lat, options.lng]);
    await pool.query(`UPDATE properties SET status = 'active' WHERE id = $1`, [id]);
    return id;
  }

  it('accepts a region-only signup and keeps the previous area-only call working', async () => {
    await seedTestRegions();
    const haifa = await insertArea('חיפה');

    await committedAs('anon', (client) =>
      client.query(`SELECT subscribe_to_alerts('city@example.com', ARRAY[$1]::uuid[], 'alerts-v1')`, [haifa]),
    );
    const cityPref = await one<{ area_id: string; region_id: string | null; municipality_id: string | null }>(
      `SELECT area_id, region_id, municipality_id FROM subscriber_preferences
       WHERE subscriber_id = (SELECT id FROM subscribers WHERE email = 'city@example.com')`,
    );
    assert.deepEqual(cityPref, { area_id: haifa, region_id: null, municipality_id: null });

    await committedAs('anon', (client) =>
      client.query(
        `SELECT subscribe_to_alerts(
           p_email => 'region@example.com',
           p_consent_version => 'alerts-v1',
           p_region_ids => ARRAY['tel_aviv']::text[]
         )`,
      ),
    );
    const regionPref = await one<{ area_id: string | null; region_id: string; municipality_id: string | null }>(
      `SELECT area_id, region_id, municipality_id FROM subscriber_preferences
       WHERE subscriber_id = (SELECT id FROM subscribers WHERE email = 'region@example.com')`,
    );
    assert.deepEqual(regionPref, { area_id: null, region_id: 'tel_aviv', municipality_id: null });
  });

  it('narrows a selected region to its municipalities and implies the region when omitted', async () => {
    await seedTestRegions();

    await committedAs('anon', (client) =>
      client.query(
        `SELECT subscribe_to_alerts(
           p_email => 'narrow@example.com',
           p_consent_version => 'alerts-v1',
           p_region_ids => ARRAY['tel_aviv', 'herzliya_ramat_hasharon']::text[],
           p_municipality_ids => ARRAY[$1]::uuid[]
         )`,
        [TEL_AVIV_MUNI_ID],
      ),
    );
    const narrowed = await pool.query<{ region_id: string; municipality_id: string | null }>(
      `SELECT region_id, municipality_id FROM subscriber_preferences
       WHERE subscriber_id = (SELECT id FROM subscribers WHERE email = 'narrow@example.com')
       ORDER BY region_id`,
    );
    assert.deepEqual(narrowed.rows, [
      { region_id: 'herzliya_ramat_hasharon', municipality_id: null },
      { region_id: 'tel_aviv', municipality_id: TEL_AVIV_MUNI_ID },
    ]);

    await committedAs('anon', (client) =>
      client.query(
        `SELECT subscribe_to_alerts(
           p_email => 'implied@example.com',
           p_consent_version => 'alerts-v1',
           p_municipality_ids => ARRAY[$1]::uuid[]
         )`,
        [HERZLIYA_MUNI_ID],
      ),
    );
    const implied = await one<{ region_id: string; municipality_id: string }>(
      `SELECT region_id, municipality_id FROM subscriber_preferences
       WHERE subscriber_id = (SELECT id FROM subscribers WHERE email = 'implied@example.com')`,
    );
    assert.deepEqual(implied, { region_id: 'herzliya_ramat_hasharon', municipality_id: HERZLIYA_MUNI_ID });
  });

  it('rejects unknown ids, an empty signup, and more than 30 targets', async () => {
    await seedTestRegions();
    await expectPgCode(
      () =>
        pool.query(
          `SELECT subscribe_to_alerts(p_email => 'a@b.co', p_consent_version => 'v1', p_region_ids => ARRAY['no_such']::text[])`,
        ),
      '22023',
    );
    await expectPgCode(
      () =>
        pool.query(
          `SELECT subscribe_to_alerts(
             p_email => 'a@b.co', p_consent_version => 'v1',
             p_municipality_ids => ARRAY['00000000-0000-4000-8000-000000000099']::uuid[]
           )`,
        ),
      '22023',
    );
    await expectPgCode(
      () => pool.query(`SELECT subscribe_to_alerts(p_email => 'a@b.co', p_consent_version => 'v1')`),
      '22023',
    );
    await withRole('anon', async (client) => {
      await expectPgCode(
        () =>
          client.query(
            `SELECT subscribe_to_alerts(p_email => 'a@b.co', p_consent_version => 'v1', p_region_ids => ARRAY['no_such']::text[])`,
          ),
        '22023',
      );
    });

    const areaIds: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      areaIds.push(await insertArea(`עיר ${i}`));
    }
    await expectPgCode(
      () =>
        pool.query(
          `SELECT subscribe_to_alerts(
             p_email => 'cap@example.com',
             p_consent_version => 'alerts-v1',
             p_area_ids => $1::uuid[],
             p_region_ids => ARRAY['tel_aviv']::text[]
           )`,
          [areaIds],
        ),
      '22023',
    );
  });

  it('matches region and municipality preferences when a listing becomes active', async () => {
    await seedTestRegions();
    await committedAs('anon', (client) =>
      client.query(
        `SELECT subscribe_to_alerts(
           p_email => 'tlv@example.com', p_consent_version => 'alerts-v1',
           p_region_ids => ARRAY['tel_aviv']::text[]
         )`,
      ),
    );
    await committedAs('anon', (client) =>
      client.query(
        `SELECT subscribe_to_alerts(
           p_email => 'herz@example.com', p_consent_version => 'alerts-v1',
           p_municipality_ids => ARRAY[$1]::uuid[]
         )`,
        [HERZLIYA_MUNI_ID],
      ),
    );
    await pool.query(`UPDATE subscribers SET email_confirmed_at = now() WHERE email IN ('tlv@example.com', 'herz@example.com')`);

    const telAvivProperty = await placedProperty({
      address: 'Rothschild 1',
      city: 'תל אביב-יפו',
      lat: 32.08,
      lng: 34.78,
    });
    const herzliyaProperty = await placedProperty({
      address: 'Sokolov 1',
      city: 'הרצליה',
      lat: 32.16,
      lng: 34.82,
    });

    const tlvAlerts = await pool.query<{ email: string }>(
      `SELECT s.email FROM alerts a JOIN subscribers s ON s.id = a.subscriber_id
       WHERE a.property_id = $1 ORDER BY s.email`,
      [telAvivProperty],
    );
    assert.deepEqual(tlvAlerts.rows.map((row) => row.email), ['tlv@example.com']);

    const herzAlerts = await pool.query<{ email: string }>(
      `SELECT s.email FROM alerts a JOIN subscribers s ON s.id = a.subscriber_id
       WHERE a.property_id = $1 ORDER BY s.email`,
      [herzliyaProperty],
    );
    assert.deepEqual(herzAlerts.rows.map((row) => row.email), ['herz@example.com']);
  });

  it('allows a municipality-only preference row and still rejects an empty target', async () => {
    await seedTestRegions();
    const subId = await insertSubscriber({ name: 'Muni', email: 'muni-only@example.com' });
    await pool.query(
      `INSERT INTO subscriber_preferences (subscriber_id, region_id, municipality_id) VALUES ($1, 'tel_aviv', $2)`,
      [subId, TEL_AVIV_MUNI_ID],
    );
    await expectPgCode(
      () => pool.query(`INSERT INTO subscriber_preferences (subscriber_id) VALUES ($1)`, [subId]),
      '23514',
    );
  });
});

