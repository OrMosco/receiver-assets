/**
 * Types for the property-page mock fixtures (mock only, no DB).
 *
 * Sources (local enrichment export, read-only from Supabase listings + gov parcel/deal data):
 * - properties.json  <- property_enrichment.csv (29 rows) + listing-only columns from listings.csv
 * - comps.json       <- comps.csv (171 rows)
 * - parcels.geojson  <- property_parcels.geojson (27 parcel polygons, WGS84)
 *
 * Rule: an empty value in the source is `null` here and means "unknown".
 * Never render a placeholder for null; hide the field instead.
 *
 * See docs/property-page-mock/data-notes.md for the meaning of every field.
 */

import type { PropertyType } from "@/lib/types";

export type { PropertyType };

/** YYYY-MM-DD */
export type IsoDate = string;
/** Postgres timestamptz as exported, e.g. "2026-11-04 12:30:00+00" (UTC). */
export type Timestamptz = string;

export type GeoPrecision = "parcel" | "street" | "city";
/** How the parcel polygon was found. "none" = no polygon. */
export type ParcelMatchMethod = "gush_chelka" | "point" | "none";
/** Search radius of the area-deals stats: meters, or the whole settlement. */
export type DealsRadius = 500 | 1000 | "settlement";
export type SizeSource = "db" | "title";
export type GushSource = "db" | "text";

export type EnrichmentFlag =
  | "type_filter_dropped"
  | "point_match_from_street_geocode"
  | "gush_chelka_not_in_parcels"
  | "multi_parcel_in_text"
  | "geocode_city_level_only";

/** One property = one listing. Key: `id` (listing UUID). */
export interface MockProperty {
  id: string;
  /** Full published tender title. Often contains gush/helka and tender number (locked fields). */
  title: string;
  /** Full address from listings.csv, e.g. "משה רינת 14, חולון" (locked until unlock). */
  address: string | null;
  city: string | null;
  property_type: PropertyType;
  size_sqm: number | null;
  /** Where size_sqm came from: the DB column, or parsed from the title. */
  size_source: SizeSource | null;
  rooms: number | null;
  /** Tender minimum price (מחיר מינימום). Locked per access spec. */
  min_price: number | null;
  gush: number | null;
  helka: number | null;
  sub_helka: number | null;
  gush_source: GushSource | null;
  lat: number | null;
  lng: number | null;
  geo_source: "address" | "parcel" | null;
  geo_precision: GeoPrecision | null;
  match_method: ParcelMatchMethod;
  /** Number of parcel candidates for the gush/helka (or containing point). */
  parcel_candidates: number;
  parcel_objectid: number | null;
  parcel_gush: number | null;
  parcel_chelka: number | null;
  parcel_locality: string | null;
  /** Registered parcel area in m² (שטח רשום), not the unit size. */
  parcel_legal_area: number | null;
  parcel_centroid_lon: number | null;
  parcel_centroid_lat: number | null;
  point_to_parcel_m: number | null;
  settlement_code: number | null;

  // ---- Area deals stats (כרטיסיית עסקאות באזור) ----
  /** Deals in the chosen radius/window. null = no stats at all. */
  deals_count: number | null;
  radius: DealsRadius | null;
  window_years: number | null;
  /** "yes" = stats restricted to deal natures matching property_type; "no" = all natures. */
  type_filter: "yes" | "no" | null;
  deals_from: IsoDate | null;
  deals_to: IsoDate | null;
  median_amount: number | null;
  avg_amount: number | null;
  median_ppsqm: number | null;
  p25_ppsqm: number | null;
  p75_ppsqm: number | null;
  /** Deals within ±30% of the property size. null = property size unknown. */
  similar_count: number | null;
  similar_median_ppsqm: number | null;
  similar_median_amount: number | null;
  /** Rough estimate = base ppsqm × size. Only for apartment/house with type-filtered stats. */
  est_value: number | null;

  // ---- Same gush+helka deals (all years) ----
  /** 0 = checked, no deals. null = no gush/helka, so not checked. */
  same_parcel_deals: number | null;
  same_parcel_last_date: IsoDate | null;
  same_parcel_median_ppsqm: number | null;
  same_parcel_median_amount: number | null;

  /** min_price / est_value. */
  min_price_vs_est: number | null;
  /** Data-quality flags from the enrichment script. Empty array = none. */
  flags: EnrichmentFlag[];

  status: string | null;
  auction_at: Timestamptz | null;
  expires_at: Timestamptz | null;
  /** true when the listing text mentions a gush. null = not marked. */
  has_gush_text: boolean | null;
  /** Derived: true if parcels.geojson has a feature for this id. */
  has_polygon: boolean;
}

export type CompType = "similar" | "same_parcel";

/** One comparable transaction. Key: (listing_id, comp_type, rank). */
export interface MockComp {
  listing_id: string;
  /** similar = up to 5 most similar area deals; same_parcel = up to 5 latest deals on same gush+helka. */
  comp_type: CompType;
  /** 1..5 within its comp_type. */
  rank: number;
  deal_date: IsoDate;
  deal_amount: number;
  /** Deal area in m². For land/plots this can be the parcel area (e.g. 4631). */
  asset_area: number | null;
  /** 0 in source for land/office deals; treat 0 as unknown. */
  room_num: number | null;
  price_per_sqm: number;
  /** Raw deal nature from the tax-authority data, e.g. "דירה בבית קומות". */
  deal_nature: string | null;
  gush: number;
  chelka: number;
  /** Zero-padded 3-digit string in the source ("000", "004"). Keep as string. */
  sub_chelka: string;
  settlement: string | null;
  /** Meters from the property center. 0 for same_parcel; null when property has no point. */
  distance_m: number | null;
}

export interface ParcelFeatureProperties {
  /** Same as MockProperty.id */
  listing_id: string;
  parcel_objectid: number | null;
  match_method: ParcelMatchMethod;
}

export type Position = [number, number];

export interface ParcelMultiPolygon {
  type: "MultiPolygon";
  /** [polygon][ring][position]; coordinates are [lng, lat] in WGS84. */
  coordinates: Position[][][];
}

export interface ParcelFeature {
  type: "Feature";
  id: string;
  properties: ParcelFeatureProperties;
  geometry: ParcelMultiPolygon;
}

export interface ParcelFeatureCollection {
  type: "FeatureCollection";
  features: ParcelFeature[];
}

/** Demo cases for the mock (see data-notes.md and property-details-coverage.md). */
export const DEMO_LISTING_IDS = {
  /** Petah Tikva, Nir 17: fullest appraisal — features, legal, documents, floor, parcel. */
  rich: "9a64b132-7d79-4fe2-b029-5bb1b69ef625",
  /** Holon, Moshe Rinat 14: sparse sheet, polygon, area stats, rough estimate. */
  full: "0b2dc1f8-3af9-4116-b3f5-1cd76b3c1dbc",
  /** Petah Tikva, Leon Blum 2: no polygon, no coordinates, no deals. */
  noPolygon: "ae56410d-e1fa-4016-b4af-8b765d7dcdb0",
  /** Had Nes: has polygon, no area deals and no same-parcel deals. */
  noDeals: "435695de-d205-4ad0-9ce4-d1edd0ccf56d",
  /** Mazkeret Batya: same-parcel deals, plus an appraisal. */
  sameParcel: "09999c49-ccf5-4ed2-946b-25a0d7269cfa",
  /** Modiin: parcel polygon is a point match, so the shown gush/helka is the parcel's. */
  approximate: "6e71e826-f877-4db1-8bdc-2094981956c8",
} as const;
