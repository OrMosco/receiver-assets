import type { ChatStatus } from "@/lib/site-chat/types";
import type { AppraisalFacts } from "@/lib/appraisal";
import type { PropertyListItem, Repository } from "@/lib/data/repository";
import type { EvidenceFact } from "@/lib/property-agent/evidence";
import { searchListings, searchSummaryFacts, toCard, type ChatCard, type SearchFilters } from "@/lib/site-chat/inventory";
import { appraisalRecordFacts, contactFact, listingFact } from "@/lib/site-chat/records";
import { marketDataPending, priceCaveat, priceFacts } from "@/lib/site-chat/price";

export type ChatRepo = Pick<Repository, "listActiveProperties" | "getAppraisalFacts">;

/** One request's read-only view of the site: the active inventory plus lazy per-property reads (anon key only). */
export type Workspace = {
  listings: PropertyListItem[];
  cities: string[];
  appraisal(propertyId: string): Promise<AppraisalFacts | null>;
  repo: ChatRepo;
  now: number;
};

export async function loadWorkspace(repo: ChatRepo, now = Date.now()): Promise<Workspace> {
  const listings = await repo.listActiveProperties({ areaId: null, cities: [], propertyTypes: [] });
  const cities = [...new Set(listings.map(property => property.city.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
  const cache = new Map<string, Promise<AppraisalFacts | null>>();
  return {
    listings, cities, repo, now,
    appraisal(propertyId) {
      if (!cache.has(propertyId)) cache.set(propertyId, repo.getAppraisalFacts(propertyId));
      return cache.get(propertyId)!;
    },
  };
}

/** Evidence and cards gathered during one turn. Fact order defines the [E#] numbering. */
export class Collector {
  onStatus?: (status: ChatStatus) => void;
  facts: EvidenceFact[] = [];
  cards: ChatCard[] = [];
  /** Facts the deterministic template should state, in order. */
  lead: string[] = [];

  add(fact: EvidenceFact, lead = false) {
    if (!this.facts.some(existing => existing.id === fact.id)) this.facts.push(fact);
    if (lead && !this.lead.includes(fact.id)) this.lead.push(fact.id);
  }

  card(card: ChatCard) {
    if (!this.cards.some(existing => existing.id === card.id) && this.cards.length < 10) this.cards.push(card);
  }

  get propertyIds() {
    return this.cards.map(card => card.id);
  }
}

export function knownIds(ws: Workspace, ids: readonly string[]) {
  const active = new Set(ws.listings.map(property => property.id));
  return [...new Set(ids)].filter(id => active.has(id));
}

export function runSearch(ws: Workspace, out: Collector, filters: SearchFilters) {
  const cities = filters.cities?.filter(city => ws.cities.includes(city.trim()));
  out.onStatus?.({ key: "searching", detail: cities?.length === 1 ? cities[0].trim() : undefined });
  const result = searchListings(ws.listings, { ...filters, cities }, ws.now);
  for (const fact of searchSummaryFacts(result)) out.add(fact, true);
  for (const property of result.properties) out.add(listingFact(property, ws.now));
  result.items.forEach(card => out.card(card));
  return result;
}

export async function runPriceCheck(ws: Workspace, out: Collector, propertyIds: readonly string[]) {
  out.onStatus?.({ key: "checking_price" });
  const ids = knownIds(ws, propertyIds).slice(0, 3);
  for (const id of ids) {
    const target = ws.listings.find(property => property.id === id)!;
    out.card(toCard(target, ws.now));
    out.add(listingFact(target, ws.now));
    for (const fact of priceFacts(target, await ws.appraisal(id), ws.listings)) out.add(fact, true);
  }
  if (ids.length) {
    out.add(priceCaveat, true);
    out.add(marketDataPending, true);
  }
  return ids;
}

/** The full public record of one property: listing fields, deadline, contact and every approved appraisal field. */
export async function runGetProperty(ws: Workspace, out: Collector, propertyId: string, focus: "all" | "contact" = "all") {
  out.onStatus?.({ key: "reading_property" });
  const [id] = knownIds(ws, [propertyId]);
  if (!id) return null;
  const target = ws.listings.find(property => property.id === id)!;
  out.card(toCard(target, ws.now));
  const all = focus === "all";
  if (!all) out.add(contactFact(target), true);
  out.add(listingFact(target, ws.now), all);
  const facts = appraisalRecordFacts(target, await ws.appraisal(id));
  for (const fact of facts) out.add(fact, all);
  return facts.length + 1;
}
