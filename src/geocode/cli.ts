export interface GeocodeCliArgs {
  limit: number | null;
  dryRun: boolean;
  propertyId: string | null;
}

export const GEOCODE_USAGE = `Usage: npm run geocode -- [--dry-run] [--limit N] [--id UUID]

Reads DATABASE_URL (direct connection or session pooler, port 5432).
MAPBOX_TOKEN is used only when a row has no block and parcel. It stays on the server.
Rows with geo_source = manual are not changed. A finished row is not requested again.
--dry-run calls the geocoders and does not write.`;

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
