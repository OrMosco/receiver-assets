import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { withClient } from './connection.ts';
import { migrationsDir } from './paths.ts';

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

/**
 * Applies pending SQL migrations in filename order.
 * Each file runs in its own transaction and is recorded in schema_migrations.
 */
export async function migrate(connectionString: string): Promise<MigrationResult> {
  return withClient(connectionString, async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const files = (await readdir(migrationsDir))
      .filter((name) => name.endsWith('.sql'))
      .sort();

    if (files.length === 0) {
      throw new Error(`No SQL migrations found in ${migrationsDir}`);
    }

    const { rows } = await client.query<{ version: string; checksum: string }>(
      'SELECT version, checksum FROM schema_migrations',
    );
    const applied = new Map(rows.map((row) => [row.version, row.checksum]));
    const known = new Set(files);

    for (const version of applied.keys()) {
      if (!known.has(version)) {
        throw new Error(`Applied migration ${version} is missing from ${migrationsDir}`);
      }
    }

    const result: MigrationResult = { applied: [], skipped: [] };

    for (const file of files) {
      const sql = await readFile(`${migrationsDir}/${file}`, 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const previous = applied.get(file);

      if (previous) {
        if (previous !== checksum) {
          throw new Error(`Migration ${file} was modified after being applied`);
        }
        result.skipped.push(file);
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)',
          [file, checksum],
        );
        await client.query('COMMIT');
        result.applied.push(file);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    return result;
  });
}

export interface MigrationFile {
  version: string;
  checksum: string;
}

export interface AppliedMigration extends MigrationFile {
  appliedAt: Date | null;
}

export interface MigrationStatus {
  /** In the repository and recorded with the same checksum. */
  applied: AppliedMigration[];
  /** In the repository, not recorded. `npm run migrate` would apply these. */
  pending: string[];
  /** Recorded with a different checksum: the file changed after it ran. */
  modified: string[];
  /** Recorded in the database, missing from the repository. */
  unknown: string[];
  /** False when the database has no schema_migrations table at all. */
  hasMigrationsTable: boolean;
}

/** Pure comparison of the repository files with the schema_migrations rows. */
export function compareMigrations(
  files: readonly MigrationFile[],
  recorded: readonly AppliedMigration[],
  hasMigrationsTable = true,
): MigrationStatus {
  const byVersion = new Map(recorded.map((row) => [row.version, row]));
  const known = new Set(files.map((file) => file.version));
  const status: MigrationStatus = { applied: [], pending: [], modified: [], unknown: [], hasMigrationsTable };
  for (const file of [...files].sort((a, b) => a.version.localeCompare(b.version))) {
    const row = byVersion.get(file.version);
    if (!row) status.pending.push(file.version);
    else if (row.checksum !== file.checksum) status.modified.push(file.version);
    else status.applied.push(row);
  }
  status.unknown = recorded
    .map((row) => row.version)
    .filter((version) => !known.has(version))
    .sort();
  return status;
}

export async function readMigrationFiles(): Promise<MigrationFile[]> {
  const names = (await readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort();
  return Promise.all(
    names.map(async (version) => ({
      version,
      checksum: createHash('sha256').update(await readFile(`${migrationsDir}/${version}`, 'utf8')).digest('hex'),
    })),
  );
}

/**
 * Which repository migrations a database has applied. Read-only: runs in a
 * READ ONLY transaction and does not create schema_migrations.
 */
export async function migrationStatus(connectionString: string): Promise<MigrationStatus> {
  const files = await readMigrationFiles();
  return withClient(connectionString, async (client) => {
    await client.query('BEGIN READ ONLY');
    try {
      const table = await client.query<{ exists: boolean }>(
        `SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists`,
      );
      if (!table.rows[0]?.exists) return compareMigrations(files, [], false);
      const { rows } = await client.query<{ version: string; checksum: string; applied_at: Date | null }>(
        'SELECT version, checksum, applied_at FROM schema_migrations',
      );
      return compareMigrations(
        files,
        rows.map((row) => ({ version: row.version, checksum: row.checksum, appliedAt: row.applied_at })),
      );
    } finally {
      await client.query('ROLLBACK');
    }
  });
}
