import { readFile } from 'node:fs/promises';
import { withClient } from './connection.ts';
import { seedFile } from './paths.ts';

const PRODUCTION_SEED_ERROR =
  'Refusing to load db/dev/seed.sql because NODE_ENV=production. Demo rows must not be applied to production.';

const MISSING_SEED_FLAG_ERROR =
  'Refusing to load db/dev/seed.sql. Set ALLOW_DEV_SEED=1 to load demo rows into a development database. Do not point this at production.';

/**
 * Gate for the seed CLI. Tests call `seed()` directly against TEST_DATABASE_URL
 * and do not need the flag. Production mode is refused either way.
 */
export function assertDevSeedAllowed(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV === 'production') {
    throw new Error(PRODUCTION_SEED_ERROR);
  }
  if (env.ALLOW_DEV_SEED !== '1') {
    throw new Error(MISSING_SEED_FLAG_ERROR);
  }
}

/** Loads db/dev/seed.sql. Safe to run more than once. Refuses NODE_ENV=production. */
export async function seed(connectionString: string): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(PRODUCTION_SEED_ERROR);
  }
  const sql = await readFile(seedFile, 'utf8');
  await withClient(connectionString, async (client) => {
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}
