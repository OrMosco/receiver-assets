import proj4 from 'proj4';

/**
 * EPSG:2039, Israel 1993 / Israeli TM Grid, to WGS84.
 * The Helmert parameters are the EPSG registry shift from Israel 1993 to WGS 84.
 * GovMap's open Parcels_ITM layer publishes this CRS. A null transform is a different datum.
 */
const ISRAEL_TM =
  '+proj=tmerc +lat_0=31.7343936111111 +lon_0=35.2045169444444 +k=1.0000067 ' +
  '+x_0=219529.584 +y_0=626907.39 +ellps=GRS80 ' +
  '+towgs84=23.772,17.49,17.859,-0.3132,-1.85274,1.67299,-5.4262 +units=m +no_defs +type=crs';

proj4.defs('EPSG:2039', ISRAEL_TM);

export function itmToWgs84(easting: number, northing: number): { lng: number; lat: number } {
  if (!Number.isFinite(easting) || !Number.isFinite(northing)) {
    throw new Error('ITM coordinates must be finite');
  }
  const [lng, lat] = proj4('EPSG:2039', 'EPSG:4326', [easting, northing]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    throw new Error('ITM conversion failed');
  }
  return { lng, lat };
}

export function wgs84ToItm(lng: number, lat: number): { x: number; y: number } {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    throw new Error('WGS84 coordinates must be finite');
  }
  const [x, y] = proj4('EPSG:4326', 'EPSG:2039', [lng, lat]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error('ITM conversion failed');
  }
  return { x, y };
}

/** Loose box around Israel, used only to reject a parcel centroid that cannot be a local pin. */
export function isPlausibleIsrael(lat: number, lng: number): boolean {
  return lat >= 29.3 && lat <= 33.5 && lng >= 34.2 && lng <= 36.0;
}
