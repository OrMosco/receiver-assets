import { withClient } from './connection.ts';

/** Archives closed properties (not by expiry, since 024). Returns how many rows were archived. */
export async function archiveExpired(connectionString: string, at: Date = new Date()): Promise<number> {
  return withClient(connectionString, async (client) => {
    const result = await client.query<{ archived: number }>(
      'SELECT archive_expired_properties($1::timestamptz) AS archived',
      [at],
    );
    return Number(result.rows[0]?.archived ?? 0);
  });
}
