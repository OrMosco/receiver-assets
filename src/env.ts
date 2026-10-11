import { config } from 'dotenv';
import { assertDistinctDatabase } from './connection.ts';

config();

const MISSING_DATABASE_URL =
  'DATABASE_URL is not set. Copy .env.example to .env and paste the Supabase direct connection string (sslmode=require).';

const MISSING_TEST_DATABASE_URL =
  'TEST_DATABASE_URL is not set. Point it at a separate Supabase project. ' +
  'Tests drop and recreate schema public and will not use DATABASE_URL.';

/** App database. Migrations, seed, and archive use this. */
export function databaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error(MISSING_DATABASE_URL);
  return url;
}

/**
 * Database that tests are allowed to reset.
 * Required, and it must not be the same Supabase project or database as DATABASE_URL.
 */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL?.trim();
  if (!url) throw new Error(MISSING_TEST_DATABASE_URL);
  assertDistinctDatabase(url, process.env.DATABASE_URL);
  return url;
}
