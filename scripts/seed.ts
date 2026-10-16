import { databaseUrl } from '../src/env.ts';
import { seed } from '../src/seed.ts';

try {
  await seed(databaseUrl());
  console.log('Seed data loaded.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
