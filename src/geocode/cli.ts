export interface GeocodeCliArgs {
  limit: number | null;
  dryRun: boolean;
  propertyId: string | null;
}

export const GEOCODE_USAGE = `Usage: npm run geocode -- [--dry-run] [--limit N] [--id UUID]

Reads DATABASE_URL (direct connection or session pooler, port 5432).
Free sources only, no token: Survey of Israel parcels by block and parcel, then
OpenStreetMap Nominatim for the address (one request per second). An address
point is kept only inside the city polygon in LOCALITY_BOUNDARIES_PATH
(default data/locality-boundaries.json, built by npm run geocode:localities).
Each parcel and address is requested once; answers are kept in geocode_cache.
Rows with geo_source = manual are not changed. A finished row is not requested again.
--dry-run calls the geocoders and writes nothing, not even the cache.`;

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
