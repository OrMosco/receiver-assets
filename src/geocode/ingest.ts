import { locateProperty, type LocateDeps } from './locate.ts';
import { loadProperty, writeLocation, type Queryable } from './persist.ts';
import { geocodeSkipReason, logGeocode, type Logger, type StoredGeocode } from './types.ts';

export type IngestDeps = LocateDeps & {
  dryRun?: boolean;
  logger?: Logger;
};

/**
 * Geocode one property after it is inserted.
 *
 * Ingestion calls this with the new id. The backfill calls it for rows that
 * were stored earlier. Both paths refuse to overwrite geo_source = 'manual',
 * and a second call does not request the network again once geocoded_at is set.
 * Run it as the database owner. service_role cannot change these columns on a
 * reviewed listing; that attempt comes back as blocked and is not stored.
 */
export async function geocodeIngestedProperty(
  sql: Queryable,
  propertyId: string,
  deps: IngestDeps,
): Promise<StoredGeocode> {
  const logger = deps.logger ?? logGeocode;
  const row = await loadProperty(sql, propertyId);
  if (!row) {
    logger('geocode.skipped', { property_id: propertyId, reason: 'missing' });
    return { status: 'skipped', reason: 'missing' };
  }

  const skip = geocodeSkipReason(row);
  if (skip) {
    logger('geocode.skipped', { property_id: propertyId, reason: skip, geo_source: row.geoSource });
    return { status: 'skipped', reason: skip };
  }

  const located = await locateProperty(row, deps);
  if (located.status === 'retry') return located;
  if (deps.dryRun) {
    logger('geocode.dry_run', {
      property_id: propertyId,
      status: located.status,
      reason: located.status === 'needs_review' ? located.reason : null,
      geo_source: located.status === 'located' ? located.geoSource : null,
    });
    return located;
  }

  const written = await writeLocation(sql, propertyId, located);
  if (written.status === 'blocked') {
    logger('geocode.blocked', { property_id: propertyId, reason: 'review_guard' });
  }
  return written;
}
