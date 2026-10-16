import { readFile } from 'node:fs/promises';
import { withClient } from './connection.ts';
import { seedFile } from './paths.ts';

/** Loads db/seed.sql. Safe to run more than once. */
export async function seed(connectionString: string): Promise<void> {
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
