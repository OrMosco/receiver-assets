import pg from 'pg';

const SSL_QUERY_KEYS = new Set(['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']);

export interface DatabaseTarget {
  user: string;
  host: string;
  port: string;
  database: string;
  /** Supabase project ref, when the URL is a direct or pooler connection string. */
  supabaseProjectRef: string | null;
}

/** Host, port, database, role, and Supabase project. The password is not included. */
export function databaseTarget(connectionString: string): DatabaseTarget {
  const url = new URL(connectionString);
  const user = decodeURIComponent(url.username).toLowerCase();
  const host = url.hostname.toLowerCase();
  const database = decodeURIComponent(url.pathname.replace(/^\//, '')).toLowerCase();
  const direct = host.match(/^db\.([a-z0-9]+)\.supabase\.co$/);
  const pooled = user.match(/^postgres\.([a-z0-9]+)$/);

  return {
    user,
    host,
    port: url.port || '5432',
    database,
    supabaseProjectRef: direct?.[1] ?? pooled?.[1] ?? null,
  };
}

export function describeTarget(connectionString: string): string {
  const target = databaseTarget(connectionString);
  const project = target.supabaseProjectRef ? ` project ${target.supabaseProjectRef}` : '';
  return `${target.user}@${target.host}:${target.port}/${target.database}${project}`;
}

/**
 * True when both URLs are the same database, including a Supabase direct
 * connection and the pooler URL for that same project.
 */
export function isSameDatabase(left: string, right: string): boolean {
  const a = databaseTarget(left);
  const b = databaseTarget(right);
  if (
    a.supabaseProjectRef &&
    b.supabaseProjectRef &&
    a.supabaseProjectRef === b.supabaseProjectRef
  ) {
    return true;
  }
  return a.user === b.user && a.host === b.host && a.port === b.port && a.database === b.database;
}

/** Tests reset schema public. They must not be pointed at the app database. */
export function assertDistinctDatabase(testUrl: string, appUrl: string | undefined): void {
  if (!appUrl?.trim()) return;
  if (!isSameDatabase(testUrl, appUrl)) return;

  const ref = databaseTarget(testUrl).supabaseProjectRef;
  const where = ref ? `Supabase project ${ref}` : describeTarget(testUrl);
  throw new Error(
    `TEST_DATABASE_URL points at the same database as DATABASE_URL (${where}). ` +
      'Tests drop and recreate schema public. Create a separate Supabase project for tests.',
  );
}

/**
 * Migrations, seed, archive, and tests need a session.
 * Supabase's transaction pooler (port 6543) cannot run them.
 */
export function assertSessionConnection(connectionString: string): void {
  const url = new URL(connectionString);
  const transactionPooler = url.port === '6543' || url.searchParams.get('pgbouncer') === 'true';
  if (!transactionPooler) return;

  throw new Error(
    'Use the Supabase direct connection (db.<project-ref>.supabase.co:5432) or the session pooler ' +
      '(*.pooler.supabase.com:5432). Port 6543 is the transaction pooler; it cannot run migrations or tests. ' +
      `Refusing ${describeTarget(connectionString)}.`,
  );
}

/**
 * SSL settings for node-pg.
 * Supabase requires TLS. `sslmode=require` in current node-pg is treated like
 * verify-full and can reject the pooler certificate, so `require` encrypts
 * without that hostname check. `verify-full` still verifies. `disable` stays off.
 */
export function pgConfig(connectionString: string): pg.ClientConfig {
  const sslmode = new URL(connectionString).searchParams.get('sslmode');
  return {
    connectionString: stripSslQuery(connectionString),
    ssl: sslSettings(sslmode),
    connectionTimeoutMillis: 15_000,
  };
}

export async function withClient<T>(
  connectionString: string,
  run: (client: pg.Client) => Promise<T>,
): Promise<T> {
  assertSessionConnection(connectionString);
  const client = new pg.Client(pgConfig(connectionString));
  await client.connect();
  try {
    await client.query('SET search_path TO public');
    return await run(client);
  } finally {
    await client.end();
  }
}

function sslSettings(sslmode: string | null): pg.ClientConfig['ssl'] {
  if (sslmode === 'disable') return false;
  if (sslmode === 'verify-ca' || sslmode === 'verify-full') {
    return { rejectUnauthorized: true };
  }
  return { rejectUnauthorized: false };
}

function stripSslQuery(connectionString: string): string {
  const queryAt = connectionString.indexOf('?');
  if (queryAt === -1) return connectionString;

  const base = connectionString.slice(0, queryAt);
  const params = new URLSearchParams(connectionString.slice(queryAt + 1));
  for (const key of [...params.keys()]) {
    if (SSL_QUERY_KEYS.has(key.toLowerCase())) params.delete(key);
  }
  const rest = params.toString();
  return rest ? `${base}?${rest}` : base;
}
