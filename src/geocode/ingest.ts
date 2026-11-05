import { locateProperty, type LocateDeps } from './locate.ts';
import { loadProperty, writeLocation, type Queryable } from './persist.ts';
import { geocodeSkipReason, isParcelUpgrade, logGeocode, type Logger, type StoredGeocode } from './types.ts';

export type IngestDeps = LocateDeps & {
  dryRun?: boolean;
  logger?: Logger;
};

/**
 * Geocode one property after it is inserted.
 *
 * Ingestion calls this with the new id. The backfill calls it for rows that
 * were stored earlier. Both paths refuse to overwrite geo_source = 'manual',
 * and a row that already has a point is not requested again, except an
 * address point that can move to the row's own block and parcel.
 * Only a located point is written. A row without a point stays as it is.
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

  const upgrade = isParcelUpgrade(row);
  const located = await locateProperty(row, deps);
  if (located.status !== 'located') return located;
  // An address point stays as it is unless its own block and parcel located it.
  if (upgrade && located.geoSource !== 'parcel') {
    logger('geocode.skipped', { property_id: propertyId, reason: 'already_done', geo_source: row.geoSource });
    return { status: 'skipped', reason: 'already_done' };
  }
  if (deps.dryRun) {
    logger('geocode.dry_run', {
      property_id: propertyId,
      status: located.status,
      geo_source: located.geoSource,
      derived_gush: located.derivedParcel?.gush ?? null,
      derived_helka: located.derivedParcel?.helka ?? null,
    });
    return located;
  }

  const written = await writeLocation(sql, propertyId, located);
  if (written.status === 'blocked') {
    logger('geocode.blocked', { property_id: propertyId, reason: 'review_guard' });
  }
  return written;
}
