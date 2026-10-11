import { archiveExpired } from '../src/archive.ts';
import { databaseUrl } from '../src/env.ts';

try {
  const archived = await archiveExpired(databaseUrl());
  console.log(`Archived ${archived} propert${archived === 1 ? 'y' : 'ies'}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
