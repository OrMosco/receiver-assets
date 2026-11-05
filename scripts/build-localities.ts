import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { buildLocalityFile } from '../src/geocode/localities-build.ts';
import { DEFAULT_LOCALITIES_PATH } from '../src/geocode/localities.ts';

const USAGE = `Usage: npm run geocode:localities -- <boundaries.geojson> [--source TEXT] [--out PATH]
    [--name-field FIELD]... [--alias-field FIELD]...

Builds the local city-check file for npm run geocode from a GeoJSON
FeatureCollection of locality or municipal boundaries (WGS84 or EPSG:2039).
Writes ${DEFAULT_LOCALITIES_PATH} unless --out is given. Reads only the file you pass;
it does not download anything.`;

function parseArgs(argv: readonly string[]) {
  let input: string | null = null;
  let out = process.env.LOCALITY_BOUNDARIES_PATH?.trim() || DEFAULT_LOCALITIES_PATH;
  let source: string | null = null;
  const nameFields: string[] = [];
  const aliasFields: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      const next = argv[i + 1];
      i += 1;
      if (!next) throw new Error(`${arg} expects a value. ${USAGE}`);
      return next;
    };
    if (arg === '--help' || arg === '-h') throw new Error('USAGE');
    else if (arg === '--out') out = value();
    else if (arg === '--source') source = value();
    else if (arg === '--name-field') nameFields.push(value());
    else if (arg === '--alias-field') aliasFields.push(value());
    else if (arg && !arg.startsWith('--') && !input) input = arg;
    else throw new Error(`Unknown argument ${arg ?? ''}. ${USAGE}`);
  }
  if (!input) throw new Error(USAGE);
  return { input, out, source: source ?? input, nameFields, aliasFields };
}

try {
  const args = parseArgs(process.argv.slice(2));
  const geojson = JSON.parse(await readFile(args.input, 'utf8')) as unknown;
  const { file, skipped } = buildLocalityFile(geojson, {
    source: args.source,
    nameFields: args.nameFields.length > 0 ? args.nameFields : undefined,
    aliasFields: args.aliasFields.length > 0 ? args.aliasFields : undefined,
  });
  if (file.localities.length === 0) throw new Error('No localities with a name and a polygon were found.');
  await mkdir(dirname(args.out), { recursive: true });
  await writeFile(args.out, `${JSON.stringify(file)}\n`, 'utf8');
  console.log(`Wrote ${file.localities.length} localities to ${args.out}. Skipped ${skipped.length} features.`);
  for (const entry of skipped.slice(0, 20)) console.log(`  skipped #${entry.index}: ${entry.reason}`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message === 'USAGE') {
    console.log(USAGE);
    process.exit(0);
  }
  console.error(message);
  process.exit(1);
}
