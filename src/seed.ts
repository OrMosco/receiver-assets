import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { seedFile } from './paths.ts';

/** Loads db/seed.sql. Safe to run more than once. */
export async function seed(connectionString: string): Promise<void> {
  const sql = await readFile(seedFile, 'utf8');
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  } finally {
    await client.end();
  }
}
