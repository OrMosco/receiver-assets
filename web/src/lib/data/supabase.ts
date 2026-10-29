import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { daysToAuction } from "@/lib/days";
import { applyActiveFilters, compareAreas, compareAuctionAt, type PropertyFilters } from "@/lib/query";
import {
  isImageSource,
  isPropertyStatus,
  isPropertyType,
  type Area,
  type ImageSource,
  type PropertyWithDaysLeft,
  type ReceiverPublic,
  type Subscriber,
  type SubscriberPreference,
} from "@/lib/types";
import type { SubscribeInput } from "@/lib/validate";
import {
  DataAccessError,
  type CreateSubscriberResult,
  type PropertyDetail,
  type PropertyListItem,
  type Repository,
} from "@/lib/data/repository";

/**
 * Anon access from migration 006:
 * - read `areas`, active unarchived `properties_with_days_left`, and `receivers_public`
 * - insert `subscribers` and `subscriber_preferences`, without reading them back
 * Ids are generated here. `.insert().select()` and deletes are not allowed for anon.
 * A configured project that rejects a call does not fall back to the mock.
 */
export function createSupabaseRepository(url: string, anonKey: string): Repository {
  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    listAreas: () => listAreas(supabase),
    listActiveProperties: (filters) => listActiveProperties(supabase, filters),
    getActiveProperty: (id) => getActiveProperty(supabase, id),
    createSubscriber: (input) => createSubscriber(supabase, input),
  };
}

async function listAreas(supabase: SupabaseClient): Promise<Area[]> {
  const { data, error } = await supabase.from("areas").select("id, city, neighborhood, created_at");
  if (error) throw new DataAccessError(error.message, { cause: error });
  return (data ?? []).map(mapArea).sort(compareAreas);
}

async function listActiveProperties(
  supabase: SupabaseClient,
  filters: PropertyFilters,
): Promise<PropertyListItem[]> {
  const [areaList, rows] = await Promise.all([
    listAreas(supabase),
    fetchActiveProperties(supabase),
  ]);
  return applyActiveFilters(rows, filters, areaList)
    .sort((left, right) => compareAuctionAt(left.auction_at, right.auction_at))
    .map((property) => attachArea(property, areaList));
}

async function getActiveProperty(
  supabase: SupabaseClient,
  id: string,
): Promise<PropertyDetail | null> {
  const { data, error } = await supabase
    .from("properties_with_days_left")
    .select("*")
    .eq("id", id)
    .eq("status", "active")
    .eq("is_archived", false)
    .maybeSingle();
  if (error) throw new DataAccessError(error.message, { cause: error });
  if (!data) return null;

  const property = mapProperty(data);
  const areaList = await listAreas(supabase);
  const receiver = property.receiver_id
    ? await fetchPublicReceiver(supabase, property.receiver_id)
    : null;
  return { ...attachArea(property, areaList), receiver };
}

async function fetchActiveProperties(supabase: SupabaseClient): Promise<PropertyWithDaysLeft[]> {
  const { data, error } = await supabase
    .from("properties_with_days_left")
    .select("*")
    .eq("status", "active")
    .eq("is_archived", false)
    .order("auction_at", { ascending: true, nullsFirst: false });
  if (error) throw new DataAccessError(error.message, { cause: error });
  return (data ?? []).map(mapProperty);
}

async function fetchPublicReceiver(
  supabase: SupabaseClient,
  id: string,
): Promise<ReceiverPublic | null> {
  const { data, error } = await supabase
    .from("receivers_public")
    .select("id, name, law_firm")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new DataAccessError(error.message, { cause: error });
  return data ? mapPublicReceiver(data) : null;
}

async function createSubscriber(
  supabase: SupabaseClient,
  input: SubscribeInput,
): Promise<CreateSubscriberResult> {
  const { data: areas, error: areaError } = await supabase
    .from("areas")
    .select("id")
    .in("id", input.areaIds);
  if (areaError) throw new DataAccessError(areaError.message, { cause: areaError });
  if ((areas ?? []).length !== input.areaIds.length) {
    return { ok: false, reason: "unknown_area" };
  }

  const now = new Date().toISOString();
  const subscriber: Subscriber = {
    id: crypto.randomUUID(),
    name: input.name,
    email: input.email,
    phone: input.phone,
    preferred_channel: "email",
    signed_up_at: now,
    subscription_status: "active",
    created_at: now,
    updated_at: now,
  };
  const { error: insertError } = await supabase.from("subscribers").insert({
    id: subscriber.id,
    name: subscriber.name,
    email: subscriber.email,
    phone: subscriber.phone,
    preferred_channel: subscriber.preferred_channel,
  });
  if (insertError) {
    if (insertError.code === "23505") return { ok: false, reason: "duplicate_email" };
    throw new DataAccessError(insertError.message, { cause: insertError });
  }

  const preferences: SubscriberPreference[] = input.areaIds.map((areaId) => ({
    id: crypto.randomUUID(),
    subscriber_id: subscriber.id,
    area_id: areaId,
    address: null,
    property_type: input.propertyType,
    min_price: input.minPrice,
    max_price: input.maxPrice,
    created_at: now,
  }));
  const { error: preferenceError } = await supabase.from("subscriber_preferences").insert(
    preferences.map((row) => ({
      id: row.id,
      subscriber_id: row.subscriber_id,
      area_id: row.area_id,
      property_type: row.property_type,
      min_price: row.min_price,
      max_price: row.max_price,
    })),
  );
  if (preferenceError) {
    throw new DataAccessError(preferenceError.message, { cause: preferenceError });
  }

  return { ok: true, subscriber, preferences };
}

function attachArea(property: PropertyWithDaysLeft, areaList: readonly Area[]): PropertyListItem {
  return {
    ...property,
    area: areaList.find((area) => area.id === property.area_id) ?? null,
  };
}

function mapArea(row: Record<string, unknown>): Area {
  return {
    id: requiredString(row.id, "areas.id"),
    city: requiredString(row.city, "areas.city"),
    neighborhood: nullableString(row.neighborhood),
    created_at: requiredString(row.created_at, "areas.created_at"),
  };
}

function mapPublicReceiver(row: Record<string, unknown>): ReceiverPublic {
  return {
    id: requiredString(row.id, "receivers_public.id"),
    name: requiredString(row.name, "receivers_public.name"),
    law_firm: requiredString(row.law_firm, "receivers_public.law_firm"),
  };
}

function mapProperty(row: Record<string, unknown>): PropertyWithDaysLeft {
  const propertyType = requiredString(row.property_type, "property_type");
  const status = requiredString(row.status, "status");
  if (!isPropertyType(propertyType)) {
    throw new DataAccessError(`Unknown property_type: ${propertyType}`);
  }
  if (!isPropertyStatus(status)) {
    throw new DataAccessError(`Unknown status: ${status}`);
  }
  const days = asNumber(row.days_left);
  if (days === null || !Number.isInteger(days)) {
    throw new DataAccessError("days_left is missing");
  }

  return {
    id: requiredString(row.id, "id"),
    lawyer_email: nullableString(row.lawyer_email),
    lawyer_phone: optionalString(row, "lawyer_phone"),
    law_firm: requiredString(row.law_firm, "law_firm"),
    address: requiredString(row.address, "address"),
    city: requiredString(row.city, "city"),
    property_type: propertyType,
    name: nullableString(row.name),
    normalized_address: requiredString(row.normalized_address, "normalized_address"),
    area_id: nullableString(row.area_id),
    size_sqm: asNumber(row.size_sqm),
    gush: optionalNumber(row, "gush"),
    helka: optionalNumber(row, "helka"),
    sub_helka: optionalNumber(row, "sub_helka"),
    rooms: optionalNumber(row, "rooms"),
    lat: optionalNumber(row, "lat"),
    lng: optionalNumber(row, "lng"),
    min_price: asNumber(row.min_price),
    auction_at: nullableString(row.auction_at),
    market_comparison: nullableString(row.market_comparison),
    avg_price_per_sqm: asNumber(row.avg_price_per_sqm),
    recommended_bid: asNumber(row.recommended_bid),
    receiver_id: nullableString(row.receiver_id),
    document_url: nullableString(row.document_url),
    image_url: optionalString(row, "image_url"),
    image_source: optionalImageSource(row),
    image_is_illustrative: optionalBoolean(row, "image_is_illustrative"),
    image_captured_at: optionalString(row, "image_captured_at"),
    status,
    scanned_at: requiredString(row.scanned_at, "scanned_at"),
    expires_at: requiredString(row.expires_at, "expires_at"),
    is_archived: row.is_archived === true,
    archived_at: nullableString(row.archived_at),
    dedup_key: requiredString(row.dedup_key, "dedup_key"),
    created_at: requiredString(row.created_at, "created_at"),
    updated_at: requiredString(row.updated_at, "updated_at"),
    days_left: days,
    days_to_auction: optionalDaysToAuction(row),
  };
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new DataAccessError(`Missing ${field}`);
  }
  return value;
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function hasOwn(row: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(row, key);
}

/** Missing column (pre-007) and SQL null both become null. */
function optionalString(row: Record<string, unknown>, key: string): string | null {
  if (!hasOwn(row, key)) return null;
  return nullableString(row[key]);
}

function optionalBoolean(row: Record<string, unknown>, key: string): boolean {
  if (!hasOwn(row, key)) return false;
  return row[key] === true;
}

function optionalImageSource(row: Record<string, unknown>): ImageSource | null {
  if (!hasOwn(row, "image_source")) return null;
  const value = row.image_source;
  return typeof value === "string" && isImageSource(value) ? value : null;
}

/** Use the view column when the migration is present. Otherwise count from `auction_at`. */
function optionalDaysToAuction(row: Record<string, unknown>): number | null {
  if (hasOwn(row, "days_to_auction")) {
    const days = asNumber(row.days_to_auction);
    return days !== null && Number.isInteger(days) ? days : null;
  }
  return daysToAuction(nullableString(row.auction_at));
}

/** Missing column and SQL null both become null. */
function optionalNumber(row: Record<string, unknown>, key: string): number | null {
  if (!hasOwn(row, key)) return null;
  return asNumber(row[key]);
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}
