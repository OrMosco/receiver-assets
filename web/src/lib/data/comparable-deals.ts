/**
 * Internal contract for the future transaction importer, property page and agent.
 * The adapter owns matching, filtering and SQL aggregates. Public routes must
 * wait for approval of the dataset's terms and a maintained data source.
 */
export type ComparableQuery = {
  propertyId: string;
  segment: "apartment_unit" | "house" | "plot" | "commercial";
  /** Reporting window ending at dataMaxDate. Default 24 months, supported 6–60. */
  months?: number;
  areaMin?: number;
  areaMax?: number;
  roomsMin?: number;
  roomsMax?: number;
};

export type ComparableDeal = {
  /** Stable, non-personal transaction key for deduplication and tracing. */
  dealId: string;
  dealDate: string;
  amount: number;
  areaSqm: number;
  pricePerSqm: number;
  rooms: number | null;
  gush: number;
  helka: number;
  subHelka: number | null;
};

export type GushMarketStats = {
  gush: number;
  transactions_total: number;
  transactions_2y: number;
  median_price_per_sqm_2y: number | null;
  median_apartment_price: number | null;
  year_from: number;
  year_to: number;
  gush_url?: string | null;
};

export type ComparableMarketData = {
  propertyId: string;
  sourceLabel: string;
  sourceUrl: string;
  /** Latest covered deal and ingestion timestamp from dataset_versions. */
  dataMaxDate: string;
  loadedAt: string;
  basis: "same_sub_parcel" | "same_building" | "same_gush_helka" | "same_street"
    | "nearby" | "same_gush" | "same_municipality";
  /** Describe actual anchor, geocoding precision and any fallback. */
  matchExplanation: string;
  /** Unique whole-unit transactions at the selected match level after exclusions. */
  n: number;
  excludedOutliers: number;
  /** Null for fewer than five comparables. Percentiles use the full matched cohort. */
  pricePerSqm: { p25: number; median: number; p75: number } | null;
  /** Up to ten examples from that cohort. */
  sample: readonly ComparableDeal[];
  /** Broader cadastral block statistics for the market card, with their own counts. */
  gushMarketStats: readonly GushMarketStats[];
};

/**
 * Inject only into an authorized internal caller until publication is approved.
 * Null means the dataset is unavailable. A completed query may have n=0.
 * Propagate read failures so both consumers can display a retryable error.
 */
export interface ComparableDealsRepository {
  findComparableDeals(query: ComparableQuery): Promise<ComparableMarketData | null>;
}
