/**
 * Slot for the national transactions dataset (Or, 03/12/2026: "coming soon").
 * Price estimate by area, size and rooms from comparable deals. NOT built yet:
 * no table, no import, no tool registered with the planner.
 *
 * TODO(site-chat v2): once migration 030 (deals, deal_area_stats, dataset_versions,
 * see docs/smart-agent-technical-prd.md §6.4) is live and the data terms are approved:
 *   1. implement MarketEstimateProvider over a SECURITY DEFINER RPC (anon has no table access);
 *   2. register a `market_estimate` tool in planner.ts next to price_check;
 *   3. emit evidence with dataset date and n (no median below 5 deals);
 *   4. drop `marketDataPending` from price.ts.
 * The shared contract for comparables lives in lib/data/comparable-deals.ts.
 */
export type MarketEstimateInput = {
  propertyId: string;
  municipalityId?: string;
  segment: "apartment_unit" | "house" | "plot" | "commercial";
  sizeSqm?: number;
  rooms?: number;
  months?: number;
};

export type MarketEstimate = {
  n: number;
  pricePerSqm: { p25: number; median: number; p75: number } | null;
  estimate: { low: number; mid: number; high: number } | null;
  dataMaxDate: string;
  basis: string;
};

export interface MarketEstimateProvider {
  estimate(input: MarketEstimateInput): Promise<MarketEstimate | null>;
}

/** No provider yet. The planner checks this before offering the tool. */
export const marketEstimateProvider: MarketEstimateProvider | null = null;
