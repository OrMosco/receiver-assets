import pg from 'pg';

/** Archives expired or closed properties. Returns how many rows were archived. */
export async function archiveExpired(connectionString: string, at: Date = new Date()): Promise<number> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const result = await client.query<{ archived: number }>(
      'SELECT archive_expired_properties($1::timestamptz) AS archived',
      [at],
    );
    return Number(result.rows[0]?.archived ?? 0);
  } finally {
    await client.end();
  }
}
