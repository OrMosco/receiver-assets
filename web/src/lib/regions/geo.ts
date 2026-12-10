/**
 * Region and municipality geometry for the map and the alerts picker.
 * The files live in `public/geo` and are fetched when a screen needs them,
 * so they stay out of the JS bundle and off pages that never open a map.
 * `properties.region_id` (migration 026) is optional: a missing column is null
 * and the map assigns a region by point-in-polygon.
 */

export const REGION_GEOJSON_URL = "/geo/regions.geojson";
export const MUNICIPALITY_GEOJSON_URL = "/geo/municipalities.geojson";

export type LngLat = [number, number];
export type LinearRing = LngLat[];
export type RegionGeometry =
  | { type: "Polygon"; coordinates: LinearRing[] }
  | { type: "MultiPolygon"; coordinates: LinearRing[][] };

export type BBox = [number, number, number, number];

export type RegionProperties = {
  id: string;
  name_he: string;
  sort_order: number;
  label_lat: number | null;
  label_lng: number | null;
  bbox: BBox;
};

export type RegionFeature = {
  type: "Feature";
  geometry: RegionGeometry;
  properties: RegionProperties;
};

export type RegionCollection = {
  type: "FeatureCollection";
  features: RegionFeature[];
};

export type MunicipalityProperties = {
  id: string;
  name_he: string;
  region_id: string;
  bbox: BBox;
};

export type MunicipalityFeature = {
  type: "Feature";
  geometry: RegionGeometry;
  properties: MunicipalityProperties;
};

export type MunicipalityCollection = {
  type: "FeatureCollection";
  features: MunicipalityFeature[];
};

export type RegionLabelCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    geometry: { type: "Point"; coordinates: LngLat };
    properties: { id: string; name_he: string };
  }>;
};

/** Query-param guard. Region ids are short slugs such as `tel_aviv`. */
export function isRegionId(value: string): boolean {
  return /^[a-z0-9_]{1,64}$/.test(value);
}

/**
 * `region_id` and `municipality_id` from a `properties_with_days_left` row.
 * A missing key (migration 026 not applied) and SQL null both become null.
 */
export function regionColumns(row: Record<string, unknown>): {
  region_id: string | null;
  municipality_id: string | null;
} {
  return {
    region_id: textOrNull(row.region_id),
    municipality_id: textOrNull(row.municipality_id),
  };
}

export function parseRegionCollection(value: unknown): RegionCollection {
  const features: RegionFeature[] = [];
  for (const feature of featuresOf(value)) {
    const parsed = parseRegionFeature(feature);
    if (parsed) features.push(parsed);
  }
  features.sort(
    (left, right) =>
      left.properties.sort_order - right.properties.sort_order ||
      left.properties.id.localeCompare(right.properties.id),
  );
  return { type: "FeatureCollection", features };
}

export function parseMunicipalityCollection(value: unknown): MunicipalityCollection {
  const features: MunicipalityFeature[] = [];
  for (const feature of featuresOf(value)) {
    const parsed = parseMunicipalityFeature(feature);
    if (parsed) features.push(parsed);
  }
  features.sort((left, right) => left.properties.name_he.localeCompare(right.properties.name_he, "he"));
  return { type: "FeatureCollection", features };
}

/** Hebrew labels, one point per region that has a name and a label anchor. */
export function regionLabelCollection(regions: RegionCollection): RegionLabelCollection {
  return {
    type: "FeatureCollection",
    features: regions.features.flatMap((feature) => {
      const { id, name_he, label_lat, label_lng } = feature.properties;
      if (!name_he || label_lat === null || label_lng === null) return [];
      return [
        {
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [label_lng, label_lat] as LngLat },
          properties: { id, name_he },
        },
      ];
    }),
  };
}

/** [[west, south], [east, north]] for Mapbox fitBounds. */
export function regionBounds(feature: { properties: { bbox: BBox } }): [[number, number], [number, number]] {
  const [west, south, east, north] = feature.properties.bbox;
  return [
    [west, south],
    [east, north],
  ];
}

export function collectionBounds(
  features: readonly { properties: { bbox: BBox } }[],
): [[number, number], [number, number]] | null {
  if (features.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const feature of features) {
    const [featureWest, featureSouth, featureEast, featureNorth] = feature.properties.bbox;
    west = Math.min(west, featureWest);
    south = Math.min(south, featureSouth);
    east = Math.max(east, featureEast);
    north = Math.max(north, featureNorth);
  }
  if (!Number.isFinite(west)) return null;
  return [
    [west, south],
    [east, north],
  ];
}

export function municipalitiesForRegion(
  collection: MunicipalityCollection,
  regionId: string,
): MunicipalityCollection {
  return {
    type: "FeatureCollection",
    features: collection.features.filter((feature) => feature.properties.region_id === regionId),
  };
}

/**
 * Region under a WGS84 point. Overlaps keep the smaller bbox, so a city
 * region wins over the larger region it sits inside.
 */
export function regionIdAt(regions: RegionCollection, lng: number, lat: number): string | null {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  let best: { id: string; area: number } | null = null;
  for (const feature of regions.features) {
    const [west, south, east, north] = feature.properties.bbox;
    if (lng < west || lng > east || lat < south || lat > north) continue;
    if (!geometryContains(feature.geometry, lng, lat)) continue;
    const area = Math.max(0, east - west) * Math.max(0, north - south);
    if (!best || area < best.area) best = { id: feature.properties.id, area };
  }
  return best?.id ?? null;
}

/**
 * Prefer a stored `region_id` when the column is present. Otherwise place the
 * point in the region geometry. A null column still falls through, so a row
 * written before migration 026 is filtered the same way.
 */
export function regionIdOfListing(
  listing: { lat: number; lng: number; region_id?: string | null },
  regions: RegionCollection,
): string | null {
  if (typeof listing.region_id === "string" && listing.region_id.length > 0) return listing.region_id;
  return regionIdAt(regions, listing.lng, listing.lat);
}

export function filterListingsByRegion<T extends { lat: number; lng: number; region_id?: string | null }>(
  listings: readonly T[],
  regionId: string,
  regions: RegionCollection,
): T[] {
  return listings.filter((listing) => regionIdOfListing(listing, regions) === regionId);
}

export function geometryContains(geometry: RegionGeometry, lng: number, lat: number): boolean {
  if (geometry.type === "Polygon") return pointInPolygon(lng, lat, geometry.coordinates);
  return geometry.coordinates.some((polygon) => pointInPolygon(lng, lat, polygon));
}

let regionsRequest: Promise<RegionCollection> | null = null;
let municipalitiesRequest: Promise<MunicipalityCollection> | null = null;

export function loadRegionsGeoJson(): Promise<RegionCollection> {
  regionsRequest ??= fetchCollection(REGION_GEOJSON_URL, parseRegionCollection).catch((error: unknown) => {
    regionsRequest = null;
    throw error;
  });
  return regionsRequest;
}

export function loadMunicipalitiesGeoJson(): Promise<MunicipalityCollection> {
  municipalitiesRequest ??= fetchCollection(MUNICIPALITY_GEOJSON_URL, parseMunicipalityCollection).catch(
    (error: unknown) => {
      municipalitiesRequest = null;
      throw error;
    },
  );
  return municipalitiesRequest;
}

async function fetchCollection<T>(url: string, parse: (value: unknown) => T): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load ${url}`);
  return parse(await response.json());
}

function parseRegionFeature(value: unknown): RegionFeature | null {
  if (!isRecord(value)) return null;
  const geometry = parsePolygonGeometry(value.geometry);
  if (!geometry) return null;
  const bbox = geometryBbox(geometry);
  if (!bbox) return null;
  const properties = isRecord(value.properties) ? value.properties : {};
  const id = textOrNull(properties.id);
  if (!id) return null;
  const labelLat = readNumber(properties.label_lat);
  const labelLng = readNumber(properties.label_lng);
  return {
    type: "Feature",
    geometry,
    properties: {
      id,
      name_he: textOrNull(properties.name_he) ?? "",
      sort_order: readNumber(properties.sort_order) ?? 0,
      label_lat: labelLat,
      label_lng: labelLng,
      bbox,
    },
  };
}

function parseMunicipalityFeature(value: unknown): MunicipalityFeature | null {
  if (!isRecord(value)) return null;
  const geometry = parsePolygonGeometry(value.geometry);
  if (!geometry) return null;
  const bbox = geometryBbox(geometry);
  if (!bbox) return null;
  const properties = isRecord(value.properties) ? value.properties : {};
  const id = textOrNull(properties.id);
  const regionId = textOrNull(properties.region_id);
  if (!id || !regionId) return null;
  return {
    type: "Feature",
    geometry,
    properties: {
      id,
      name_he: textOrNull(properties.name_he) ?? "",
      region_id: regionId,
      bbox,
    },
  };
}

function featuresOf(value: unknown): unknown[] {
  if (!isRecord(value) || value.type !== "FeatureCollection" || !Array.isArray(value.features)) return [];
  return value.features;
}

function parsePolygonGeometry(value: unknown): RegionGeometry | null {
  if (!isRecord(value)) return null;
  if (value.type === "Polygon") {
    const coordinates = readPolygon(value.coordinates);
    return coordinates ? { type: "Polygon", coordinates } : null;
  }
  if (value.type === "MultiPolygon" && Array.isArray(value.coordinates)) {
    const coordinates: LinearRing[][] = [];
    for (const polygon of value.coordinates) {
      const read = readPolygon(polygon);
      if (!read) return null;
      coordinates.push(read);
    }
    return coordinates.length > 0 ? { type: "MultiPolygon", coordinates } : null;
  }
  return null;
}

function readPolygon(value: unknown): LinearRing[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const rings: LinearRing[] = [];
  for (const ring of value) {
    const read = readRing(ring);
    if (!read) return null;
    rings.push(read);
  }
  return rings;
}

function readRing(value: unknown): LinearRing | null {
  if (!Array.isArray(value) || value.length < 4) return null;
  const ring: LinearRing = [];
  for (const point of value) {
    const position = readPosition(point);
    if (!position) return null;
    ring.push(position);
  }
  return ring;
}

function readPosition(value: unknown): LngLat | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const lng = readNumber(value[0]);
  const lat = readNumber(value[1]);
  if (lng === null || lat === null) return null;
  return [lng, lat];
}

function geometryBbox(geometry: RegionGeometry): BBox | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const [lng, lat] of ring) {
        west = Math.min(west, lng);
        east = Math.max(east, lng);
        south = Math.min(south, lat);
        north = Math.max(north, lat);
      }
    }
  }
  if (!Number.isFinite(west)) return null;
  return [west, south, east, north];
}

function pointInPolygon(lng: number, lat: number, polygon: LinearRing[]): boolean {
  const outer = polygon[0];
  if (!outer || !pointInRing(lng, lat, outer)) return false;
  for (let index = 1; index < polygon.length; index += 1) {
    const hole = polygon[index];
    if (hole && pointInRing(lng, lat, hole)) return false;
  }
  return true;
}

function pointInRing(lng: number, lat: number, ring: LinearRing): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const current = ring[index];
    const prior = ring[previous];
    if (!current || !prior) continue;
    const [xi, yi] = current;
    const [xj, yj] = prior;
    const crosses = yi > lat !== yj > lat;
    if (!crosses || yj === yi) continue;
    const xAt = ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (lng < xAt) inside = !inside;
  }
  return inside;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function readNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}
