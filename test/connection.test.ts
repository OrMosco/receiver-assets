import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertDistinctDatabase,
  assertSessionConnection,
  isSameDatabase,
  pgConfig,
} from '../src/connection.ts';
import { resetPublicSchema } from '../src/database.ts';

const DIRECT = 'postgresql://postgres:s3cret@db.abc123.supabase.co:5432/postgres?sslmode=require';
const SAME_PROJECT_POOLER =
  'postgresql://postgres.abc123:s3cret@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require';
const OTHER_PROJECT = 'postgresql://postgres:other@db.def456.supabase.co:5432/postgres?sslmode=require';
const TRANSACTION_POOLER =
  'postgresql://postgres.abc123:s3cret@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require';

describe('Supabase connections', () => {
  it('encrypts sslmode=require without turning it into verify-full', () => {
    const config = pgConfig(
      'postgresql://postgres:p%40ss@db.abc123.supabase.co:5432/postgres?sslmode=require',
    );
    assert.equal(config.connectionString, 'postgresql://postgres:p%40ss@db.abc123.supabase.co:5432/postgres');
    assert.deepEqual(config.ssl, { rejectUnauthorized: false });
  });

  it('keeps verify-full strict and disable off', () => {
    assert.deepEqual(pgConfig('postgresql://postgres:pw@db.abc123.supabase.co:5432/postgres?sslmode=verify-full').ssl, {
      rejectUnauthorized: true,
    });
    assert.equal(pgConfig('postgresql://postgres:pw@db.example:5432/postgres?sslmode=disable').ssl, false);
  });

  it('turns SSL on when the URL does not mention it', () => {
    const config = pgConfig('postgresql://postgres:pw@db.abc123.supabase.co:5432/postgres');
    assert.deepEqual(config.ssl, { rejectUnauthorized: false });
  });

  it('treats a direct URL and the pooler URL of the same project as one database', () => {
    assert.equal(isSameDatabase(DIRECT, SAME_PROJECT_POOLER), true);
    assert.equal(isSameDatabase(DIRECT, OTHER_PROJECT), false);
    assert.throws(() => assertDistinctDatabase(SAME_PROJECT_POOLER, DIRECT), /abc123/);
    assert.doesNotThrow(() => assertDistinctDatabase(OTHER_PROJECT, DIRECT));
  });

  it('allows two databases on one host when they are not a Supabase project', () => {
    const app = 'postgresql://receiver:receiver@db.internal:5432/receiver_assets?sslmode=disable';
    const test = 'postgresql://receiver:receiver@db.internal:5432/receiver_assets_test?sslmode=disable';
    assert.equal(isSameDatabase(app, test), false);
    assert.doesNotThrow(() => assertDistinctDatabase(test, app));
  });

  it('refuses the transaction pooler before opening a connection', async () => {
    assert.throws(() => assertSessionConnection(TRANSACTION_POOLER), /6543/);
    assert.doesNotThrow(() => assertSessionConnection(SAME_PROJECT_POOLER));

    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = OTHER_PROJECT;
    try {
      await assert.rejects(() => resetPublicSchema(TRANSACTION_POOLER), /6543/);
    } finally {
      if (previous === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previous;
    }
  });

  it('refuses to reset the app database before opening a connection', async () => {
    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = DIRECT;
    try {
      await assert.rejects(() => resetPublicSchema(SAME_PROJECT_POOLER), /same database/);
    } finally {
      if (previous === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previous;
    }
  });
});
