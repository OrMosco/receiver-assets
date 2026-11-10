import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compareMigrations, readMigrationFiles } from '../src/migrate.ts';

describe('migration status', () => {
  const files = [
    { version: '001_a.sql', checksum: 'a' },
    { version: '002_b.sql', checksum: 'b' },
    { version: '003_c.sql', checksum: 'c' },
  ];

  it('sorts files into applied, pending, modified, and unknown', () => {
    const status = compareMigrations(files, [
      { version: '001_a.sql', checksum: 'a', appliedAt: new Date('2026-10-16') },
      { version: '002_b.sql', checksum: 'changed', appliedAt: null },
      { version: '000_gone.sql', checksum: 'x', appliedAt: null },
    ]);
    assert.deepEqual(status.applied.map((row) => row.version), ['001_a.sql']);
    assert.deepEqual(status.modified, ['002_b.sql']);
    assert.deepEqual(status.pending, ['003_c.sql']);
    assert.deepEqual(status.unknown, ['000_gone.sql']);
    assert.equal(status.hasMigrationsTable, true);
  });

  it('treats a database without schema_migrations as all pending', () => {
    const status = compareMigrations(files, [], false);
    assert.deepEqual(status.pending, ['001_a.sql', '002_b.sql', '003_c.sql']);
    assert.equal(status.hasMigrationsTable, false);
  });

  it('reads every migration file with a sha256 checksum', async () => {
    const read = await readMigrationFiles();
    assert.ok(read.length >= 20);
    assert.ok(read.every((file) => /^\d{3}_.+\.sql$/.test(file.version) && /^[0-9a-f]{64}$/.test(file.checksum)));
    assert.deepEqual(
      read.map((file) => file.version),
      [...read.map((file) => file.version)].sort(),
    );
  });
});
