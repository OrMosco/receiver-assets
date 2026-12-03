import type { AppraisalFacts } from "@/lib/appraisal";
import type { PropertyListItem } from "@/lib/data/repository";
import type { PropertyType } from "@/lib/types";
import { loadWorkspace } from "@/lib/site-chat/workspace";

export const now = Date.parse("2026-12-03T12:00:00Z");
const day = 86_400_000;

let seq = 0;
export function listing(over: Partial<PropertyListItem> & { city: string; property_type?: PropertyType }): PropertyListItem {
  seq += 1;
  const id = over.id ?? `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`;
  return {
    id, lawyer_email: "office@example.test", lawyer_phone: "03-5551234", law_firm: "משרד כהן ושות׳",
    address: `הרצל ${seq}`, property_type: "apartment", name: null, normalized_address: "", area_id: null,
    size_sqm: 80, rooms: 3, min_price: 1_000_000, auction_at: new Date(now + 10 * day).toISOString(),
    market_comparison: "legacy", avg_price_per_sqm: 1, recommended_bid: 2, receiver_id: "r1", document_url: null,
    image_url: null, image_source: null, image_is_illustrative: false, image_captured_at: null, status: "active",
    scanned_at: "", expires_at: "", is_archived: false, archived_at: null, dedup_key: "dk", created_at: "", updated_at: "",
    days_left: 30, days_to_auction: 10, area: null, photo_count: 2, gush: 6100, helka: 12, sub_helka: 3,
    ...over,
  } as PropertyListItem;
}

export function appraisal(propertyId: string, value: number): AppraisalFacts {
  return {
    property_id: propertyId, appraisal_date: "2026-10-06", appraised_value: value, occupancy: "vacant", floor: 2,
    building_floors: 4, building_units: null, rooms: 3, registered_area_sqm: 78.5, gross_area_sqm: null, aspects: null,
    building_position: null, finish_level: null, parking_spaces: null, parking_area_sqm: null, storage_area_sqm: null,
    year_built: 1975, tama38_year: null, has_elevator: false, has_mortgage: false, has_registry_notes: null,
    has_building_violations: false, completion_certificate_year: null, checks: [], extras: [],
    field_sources: { appraised_value: 3, occupancy: 2 }, approved_at: "2026-10-10T00:00:00Z",
  };
}

export function workspaceOf(listings: PropertyListItem[], appraisals: Record<string, AppraisalFacts> = {}) {
  return loadWorkspace({
    listActiveProperties: async () => listings,
    getAppraisalFacts: async (id: string) => appraisals[id] ?? null,
  }, now);
}
