import { withClient } from '../connection.ts';
import { geocodeIngestedProperty, type IngestDeps } from './ingest.ts';
import { listPendingPropertyIds, type Queryable } from './persist.ts';
import { createRateLimiter } from './rate-limit.ts';
import { logGeocode, type Logger, type StoredGeocode } from './types.ts';

export interface BackfillOptions extends IngestDeps {
  /** How many ungeocoded rows to read. Null means all of them. Not the HTTP rate limiter. */
  rowLimit?: number | null;
  propertyId?: string | null;
  logger?: Logger;
}

export interface BackfillSummary {
  located: number;
  needsReview: number;
  retry: number;
  skipped: number;
  blocked: number;
  missing: number;
  dryRun: boolean;
}

/**
 * Fills lat/lng for properties that have not been geocoded.
 * Idempotent: manual pins and rows that already have geocoded_at are left as they are.
 */
export async function backfillPropertyLocations(
  connectionString: string,
  options: BackfillOptions = { mapboxToken: null },
): Promise<BackfillSummary> {
  const logger = options.logger ?? logGeocode;
  const limit = options.limit ?? createRateLimiter(options.minIntervalMs ?? 250);
  const deps: BackfillOptions = { ...options, limit, logger };
  return withClient(connectionString, async (client) => {
    const sql: Queryable = {
      query: async (text, params) => {
        const result = await client.query(text, params);
        return { rowCount: result.rowCount, rows: result.rows as Record<string, unknown>[] };
      },
    };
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
      needs_review: summary.needsReview,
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
  return { located: 0, needsReview: 0, retry: 0, skipped: 0, blocked: 0, missing: 0, dryRun };
}

function countResult(summary: BackfillSummary, result: StoredGeocode): void {
  if (result.status === 'located') summary.located += 1;
  else if (result.status === 'needs_review') summary.needsReview += 1;
  else if (result.status === 'retry') summary.retry += 1;
  else if (result.status === 'blocked') summary.blocked += 1;
  else if (result.reason === 'missing') summary.missing += 1;
  else summary.skipped += 1;
}
