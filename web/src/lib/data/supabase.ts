import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { applyActiveFilters, compareAreas, compareAuctionAt, type PropertyFilters } from "@/lib/query";
import {
  isContactChannel,
  isPropertyStatus,
  isPropertyType,
  isSubscriptionStatus,
  type Area,
  type PropertyWithDaysLeft,
  type Receiver,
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
 * Reads `properties_with_days_left`, `areas`, and `receivers`.
 * Writes `subscribers` and one `subscriber_preferences` row per selected area.
 * The anon key can do this only after RLS allows those operations. Until then,
 * calls fail instead of falling back to the mock.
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
  const receiver = property.receiver_id ? await fetchReceiver(supabase, property.receiver_id) : null;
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

async function fetchReceiver(supabase: SupabaseClient, id: string): Promise<Receiver | null> {
  const { data, error } = await supabase
    .from("receivers")
    .select("id, name, law_firm, email, phone, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new DataAccessError(error.message, { cause: error });
  return data ? mapReceiver(data) : null;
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

  const { data: inserted, error: insertError } = await supabase
    .from("subscribers")
    .insert({
      name: input.name,
      email: input.email,
      phone: input.phone,
      preferred_channel: "email",
    })
    .select(
      "id, name, email, phone, preferred_channel, signed_up_at, subscription_status, created_at, updated_at",
    )
    .single();

  if (insertError) {
    if (insertError.code === "23505") return { ok: false, reason: "duplicate_email" };
    throw new DataAccessError(insertError.message, { cause: insertError });
  }

  const subscriber = mapSubscriber(inserted);
  const { data: preferenceRows, error: preferenceError } = await supabase
    .from("subscriber_preferences")
    .insert(
      input.areaIds.map((areaId) => ({
        subscriber_id: subscriber.id,
        area_id: areaId,
        property_type: input.propertyType,
        min_price: input.minPrice,
        max_price: input.maxPrice,
      })),
    )
    .select("id, subscriber_id, area_id, address, property_type, min_price, max_price, created_at");

  if (preferenceError || !preferenceRows) {
    await supabase.from("subscribers").delete().eq("id", subscriber.id);
    throw new DataAccessError(preferenceError?.message ?? "Preference insert returned no rows", {
      cause: preferenceError ?? undefined,
    });
  }

  return {
    ok: true,
    subscriber,
    preferences: preferenceRows.map(mapPreference),
  };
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

function mapReceiver(row: Record<string, unknown>): Receiver {
  return {
    id: requiredString(row.id, "receivers.id"),
    name: requiredString(row.name, "receivers.name"),
    law_firm: requiredString(row.law_firm, "receivers.law_firm"),
    email: requiredString(row.email, "receivers.email"),
    phone: nullableString(row.phone),
    created_at: requiredString(row.created_at, "receivers.created_at"),
    updated_at: requiredString(row.updated_at, "receivers.updated_at"),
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
    lawyer_email: requiredString(row.lawyer_email, "lawyer_email"),
    law_firm: requiredString(row.law_firm, "law_firm"),
    address: requiredString(row.address, "address"),
    city: requiredString(row.city, "city"),
    property_type: propertyType,
    name: nullableString(row.name),
    normalized_address: requiredString(row.normalized_address, "normalized_address"),
    area_id: nullableString(row.area_id),
    size_sqm: asNumber(row.size_sqm),
    min_price: asNumber(row.min_price),
    auction_at: nullableString(row.auction_at),
    market_comparison: nullableString(row.market_comparison),
    avg_price_per_sqm: asNumber(row.avg_price_per_sqm),
    recommended_bid: asNumber(row.recommended_bid),
    receiver_id: nullableString(row.receiver_id),
    document_url: nullableString(row.document_url),
    status,
    scanned_at: requiredString(row.scanned_at, "scanned_at"),
    expires_at: requiredString(row.expires_at, "expires_at"),
    is_archived: row.is_archived === true,
    archived_at: nullableString(row.archived_at),
    dedup_key: requiredString(row.dedup_key, "dedup_key"),
    created_at: requiredString(row.created_at, "created_at"),
    updated_at: requiredString(row.updated_at, "updated_at"),
    days_left: days,
  };
}

function mapSubscriber(row: Record<string, unknown>): Subscriber {
  const channel = requiredString(row.preferred_channel, "preferred_channel");
  const status = requiredString(row.subscription_status, "subscription_status");
  if (!isContactChannel(channel)) throw new DataAccessError(`Unknown channel: ${channel}`);
  if (!isSubscriptionStatus(status)) {
    throw new DataAccessError(`Unknown subscription_status: ${status}`);
  }
  return {
    id: requiredString(row.id, "subscribers.id"),
    name: requiredString(row.name, "subscribers.name"),
    email: requiredString(row.email, "subscribers.email"),
    phone: nullableString(row.phone),
    preferred_channel: channel,
    signed_up_at: requiredString(row.signed_up_at, "signed_up_at"),
    subscription_status: status,
    created_at: requiredString(row.created_at, "created_at"),
    updated_at: requiredString(row.updated_at, "updated_at"),
  };
}

function mapPreference(row: Record<string, unknown>): SubscriberPreference {
  const propertyTypeRaw = nullableString(row.property_type);
  let propertyType: SubscriberPreference["property_type"] = null;
  if (propertyTypeRaw) {
    if (!isPropertyType(propertyTypeRaw)) {
      throw new DataAccessError(`Unknown property_type: ${propertyTypeRaw}`);
    }
    propertyType = propertyTypeRaw;
  }
  return {
    id: requiredString(row.id, "subscriber_preferences.id"),
    subscriber_id: requiredString(row.subscriber_id, "subscriber_id"),
    area_id: nullableString(row.area_id),
    address: nullableString(row.address),
    property_type: propertyType,
    min_price: asNumber(row.min_price),
    max_price: asNumber(row.max_price),
    created_at: requiredString(row.created_at, "created_at"),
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

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}
