import pg from 'pg';

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function databaseName(connectionString: string): string {
  const url = new URL(connectionString);
  const name = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!IDENTIFIER.test(name)) {
    throw new Error(`Database name must be a plain identifier, got: ${name || '(empty)'}`);
  }
  return name;
}

export function withDatabase(connectionString: string, name: string): string {
  if (!IDENTIFIER.test(name)) {
    throw new Error(`Refusing unsafe database name: ${name}`);
  }
  const url = new URL(connectionString);
  url.pathname = `/${name}`;
  return url.toString();
}

export function testDatabaseUrl(connectionString: string): string {
  const name = databaseName(connectionString);
  return withDatabase(connectionString, name.endsWith('_test') ? name : `${name}_test`);
}

/** Drops and recreates a database. Connects via the maintenance DB `postgres`. */
export async function recreateDatabase(connectionString: string, name: string): Promise<void> {
  if (!IDENTIFIER.test(name)) {
    throw new Error(`Refusing unsafe database name: ${name}`);
  }

  const admin = new pg.Client({ connectionString: withDatabase(connectionString, 'postgres') });
  await admin.connect();
  try {
    await admin.query(
      `SELECT pg_terminate_backend(pid)
       FROM pg_stat_activity
       WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [name],
    );
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.query(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end();
  }
}
