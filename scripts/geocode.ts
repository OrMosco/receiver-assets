import { backfillPropertyLocations } from '../src/geocode/backfill.ts';
import { GEOCODE_USAGE, parseGeocodeArgs } from '../src/geocode/cli.ts';
import { rateLimitIntervalMs } from '../src/geocode/rate-limit.ts';
import { databaseUrl } from '../src/env.ts';

try {
  const args = parseGeocodeArgs(process.argv.slice(2));
  const summary = await backfillPropertyLocations(databaseUrl(), {
    mapboxToken: process.env.MAPBOX_TOKEN?.trim() || null,
    minIntervalMs: rateLimitIntervalMs(process.env.GEOCODE_MIN_INTERVAL_MS),
    rowLimit: args.limit,
    propertyId: args.propertyId,
    dryRun: args.dryRun,
  });
  const verb = summary.dryRun ? 'Would geocode' : 'Geocoded';
  console.log(
    `${verb} ${summary.located} propert${summary.located === 1 ? 'y' : 'ies'}. ` +
      `${summary.needsReview} need a manual pin. ${summary.retry} will be retried. ` +
      `${summary.skipped} skipped. ${summary.blocked} blocked. ${summary.missing} missing.`,
  );
  if (summary.missing > 0) process.exit(1);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message === 'USAGE') {
    console.log(GEOCODE_USAGE);
    process.exit(0);
  }
  console.error(message);
  process.exit(1);
}
