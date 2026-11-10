import { databaseUrl } from '../src/env.ts';
import { describeTarget } from '../src/connection.ts';
import { migrationStatus } from '../src/migrate.ts';

/**
 * Read-only: which migrations in migrations/ the DATABASE_URL database has applied.
 * Exit code 0 when the database matches the repository or is only behind it,
 * 1 when a recorded migration changed or is missing from the repository.
 */
try {
  const url = databaseUrl();
  const status = await migrationStatus(url);
  console.log(`Database: ${describeTarget(url)}`);
  if (!status.hasMigrationsTable) {
    console.log('No schema_migrations table: this database was never migrated from this repository.');
  }
  for (const row of status.applied) {
    const day = row.appliedAt ? row.appliedAt.toISOString().slice(0, 10) : '';
    console.log(`  applied   ${row.version}  ${day}`);
  }
  for (const version of status.pending) console.log(`  PENDING   ${version}`);
  for (const version of status.modified) console.log(`  MODIFIED  ${version}  (file changed after it was applied)`);
  for (const version of status.unknown) console.log(`  UNKNOWN   ${version}  (recorded in the database, not in migrations/)`);
  console.log(
    `${status.applied.length} applied, ${status.pending.length} pending, ` +
      `${status.modified.length} modified, ${status.unknown.length} unknown.`,
  );
  if (status.modified.length > 0 || status.unknown.length > 0) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
