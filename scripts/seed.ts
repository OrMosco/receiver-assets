import { databaseUrl } from '../src/env.ts';
import { assertDevSeedAllowed, seed } from '../src/seed.ts';

try {
  assertDevSeedAllowed();
  await seed(databaseUrl());
  console.log('Dev seed data loaded from db/dev/seed.sql.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
