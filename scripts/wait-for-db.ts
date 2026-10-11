import pg from 'pg';
import { databaseUrl } from '../src/env.ts';

const timeoutMs = 30_000;
const started = Date.now();
let lastError: unknown;

while (Date.now() - started < timeoutMs) {
  const client = new pg.Client({
    connectionString: databaseUrl(),
    connectionTimeoutMillis: 2_000,
  });
  try {
    await client.connect();
    await client.query('SELECT 1');
    await client.end();
    console.log('Database is ready.');
    process.exit(0);
  } catch (error) {
    lastError = error;
    await client.end().catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

console.error(`Database not ready after ${timeoutMs}ms.`);
console.error(lastError instanceof Error ? lastError.message : lastError);
process.exit(1);
