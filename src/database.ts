import './env.ts';
import { assertDistinctDatabase, assertSessionConnection, describeTarget, withClient } from './connection.ts';

/**
 * Drops and recreates schema public on the test database only.
 * Does not drop the database, and does not touch auth, storage, or extensions.
 */
export async function resetPublicSchema(connectionString: string): Promise<void> {
  assertDistinctDatabase(connectionString, process.env.DATABASE_URL);
  assertSessionConnection(connectionString);
  console.error(`Resetting schema public on ${describeTarget(connectionString)}`);

  await withClient(connectionString, async (client) => {
    await client.query('BEGIN');
    try {
      await client.query('SET search_path TO pg_catalog');
      await client.query('DROP SCHEMA IF EXISTS public CASCADE');
      await client.query('CREATE SCHEMA public');
      await client.query(`
        DO $$
        DECLARE
          role_name text;
        BEGIN
          FOREACH role_name IN ARRAY ARRAY['postgres', 'anon', 'authenticated', 'service_role']
          LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
              EXECUTE format('GRANT ALL ON SCHEMA public TO %I', role_name);
            END IF;
          END LOOP;
          EXECUTE 'GRANT ALL ON SCHEMA public TO public';
        END $$;
      `);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}
