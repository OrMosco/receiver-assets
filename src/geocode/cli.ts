export interface GeocodeCliArgs {
  limit: number | null;
  dryRun: boolean;
  propertyId: string | null;
}

export const GEOCODE_USAGE = `Usage: npm run geocode -- [--dry-run] [--limit N] [--id UUID]

Reads DATABASE_URL (direct connection or session pooler, port 5432). Free, no token.
1. Block and parcel: the Survey of Israel parcel centroid.
2. No block and parcel: OpenStreetMap Nominatim finds the house (one request per
   second, inside the listing's city), the Survey of Israel finds the parcel under
   it, and an empty gush/helka is filled from it.
3. Nothing found: no location. The row is tried again next run, from the cache.
An address point moves to the parcel centroid once the row gets its own gush/helka.
Rows with geo_source = manual are not changed. Answers are kept in geocode_cache.
--dry-run calls the services and writes nothing, not even the cache.`;

export function parseGeocodeArgs(argv: readonly string[]): GeocodeCliArgs {
  const args: GeocodeCliArgs = { limit: null, dryRun: false, propertyId: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      throw new Error('USAGE');
    }
    if (arg === '--dry-run') {
      args.dryRun = true;
      continue;
    }
    if (arg === '--limit') {
      const value = argv[i + 1];
      i += 1;
      const limit = Number(value);
      if (!value || !Number.isInteger(limit) || limit < 0) {
        throw new Error('--limit expects a non-negative integer');
      }
      args.limit = limit;
      continue;
    }
    if (arg === '--id') {
      const value = argv[i + 1];
      i += 1;
      if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
        throw new Error('--id expects a property uuid');
      }
      args.propertyId = value.toLowerCase();
      continue;
    }
    throw new Error(`Unknown argument ${arg ?? ''}. ${GEOCODE_USAGE}`);
  }
  return args;
}
