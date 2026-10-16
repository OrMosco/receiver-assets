import { databaseUrl } from '../src/env.ts';
import { migrate } from '../src/migrate.ts';

try {
  const result = await migrate(databaseUrl());
  if (result.applied.length === 0) {
    console.log(`Migrations up to date (${result.skipped.length} already applied).`);
  } else {
    console.log(`Applied ${result.applied.length} migration(s):`);
    for (const file of result.applied) {
      console.log(`  ${file}`);
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
