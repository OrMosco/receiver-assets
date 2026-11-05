import { withClient } from '../connection.ts';
import { createSqlCache } from './cache.ts';
import { geocodeIngestedProperty, type IngestDeps } from './ingest.ts';
import { listPendingPropertyIds, type Queryable } from './persist.ts';
import { NOMINATIM_MIN_INTERVAL_MS } from './nominatim.ts';
import { createRateLimiter } from './rate-limit.ts';
import { logGeocode, type Logger, type StoredGeocode } from './types.ts';

export interface BackfillOptions extends IngestDeps {
  /** How many pending rows to read. Null means all of them. Not the HTTP rate limiter. */
  rowLimit?: number | null;
  propertyId?: string | null;
  logger?: Logger;
}

export interface BackfillSummary {
  located: number;
  unlocated: number;
  retry: number;
  skipped: number;
  blocked: number;
  missing: number;
  dryRun: boolean;
}

/**
 * Fills lat/lng for properties without a point, and moves address points to
 * the row's own block and parcel once it has one. Manual pins are never touched.
 * Provider answers go to geocode_cache (018) unless a cache is passed in, so a
 * repeat run costs no requests. A dry run reads the cache and does not add to it.
 */
export async function backfillPropertyLocations(
  connectionString: string,
  options: BackfillOptions = {},
): Promise<BackfillSummary> {
  const logger = options.logger ?? logGeocode;
  const limit = options.limit ?? createRateLimiter(options.minIntervalMs ?? 250);
  const nominatimLimit = options.nominatimLimit ?? createRateLimiter(NOMINATIM_MIN_INTERVAL_MS);
  return withClient(connectionString, async (client) => {
    const sql: Queryable = {
      query: async (text, params) => {
        const result = await client.query(text, params);
        return { rowCount: result.rowCount, rows: result.rows as Record<string, unknown>[] };
      },
    };
    const cache = options.cache ?? createSqlCache(sql, { readOnly: options.dryRun === true });
    const deps: BackfillOptions = { ...options, limit, nominatimLimit, logger, cache };
    const summary = emptySummary(options.dryRun === true);
    const ids = options.propertyId
      ? [options.propertyId]
      : await listPendingPropertyIds(sql, options.rowLimit ?? null);

    for (const id of ids) {
      const result = await geocodeIngestedProperty(sql, id, deps);
      countResult(summary, result);
    }

    logger('geocode.done', {
      located: summary.located,
      unlocated: summary.unlocated,
      retry: summary.retry,
      skipped: summary.skipped,
      blocked: summary.blocked,
      missing: summary.missing,
      dry_run: summary.dryRun,
    });
    return summary;
  });
}

function emptySummary(dryRun: boolean): BackfillSummary {
  return { located: 0, unlocated: 0, retry: 0, skipped: 0, blocked: 0, missing: 0, dryRun };
}

function countResult(summary: BackfillSummary, result: StoredGeocode): void {
  if (result.status === 'located') summary.located += 1;
  else if (result.status === 'unlocated') summary.unlocated += 1;
  else if (result.status === 'retry') summary.retry += 1;
  else if (result.status === 'blocked') summary.blocked += 1;
  else if (result.reason === 'missing') summary.missing += 1;
  else summary.skipped += 1;
}
