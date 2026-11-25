import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { daysToAuction } from "@/lib/days";
import { applyActiveFilters, compareAreas, compareAuctionAt, type PropertyFilters } from "@/lib/query";
import { APPRAISAL_COLUMNS, parseAppraisalFacts, type AppraisalFacts } from "@/lib/appraisal";
import { countByProperty, publicPhotoUrl, sortPhotos } from "@/lib/photos";
import type { PublicDocument } from "@/lib/property-detail";
import {
  isImageSource,
  isPhotoClassification,
  isPropertyStatus,
  isPropertyType,
  type Area,
  type ImageSource,
  type PropertyPhoto,
  type PropertyWithDaysLeft,
  type ReceiverPublic,
} from "@/lib/types";
import type { SiteEventInput } from "@/lib/analytics";
import { regionColumns } from "@/lib/regions/geo";
import type { SubscribeInput } from "@/lib/validate";
import {
  DataAccessError,
  type SubscribeResult,
  type PropertyDetail,
  type PropertyListItem,
  type Repository,
} from "@/lib/data/repository";

/**
 * Anon access from migration 006:
 * - read `areas`, active unarchived `properties_with_days_left`, and `receivers_public`
 * - read `property_photos_public` (migration 017); never the candidates table or the private bucket
 * - read `property_appraisal_facts_public` (migration 019); never the facts table
 * - read `property_documents_public` (migration 012); never the documents table or the private bucket
 * - call `subscribe_to_alerts`, `confirm_subscription`, and `unsubscribe_alerts` (migration 020);
 *   anon has no grant on `subscribers` or `subscriber_preferences`
 * - call `track_site_event` (migration 021); anon cannot read `site_events`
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
    listPropertyPhotos: (propertyId) => listPropertyPhotos(supabase, url, propertyId),
    countPhotosByProperty: () => countPhotosByProperty(supabase),
    getAppraisalFacts: (propertyId) => getAppraisalFacts(supabase, propertyId),
    listPropertyDocuments: (propertyId) => listPropertyDocuments(supabase, propertyId),
    subscribeToAlerts: (input) => subscribeToAlerts(supabase, input),
    confirmSubscription: (token) => confirmSubscription(supabase, token),
    unsubscribeAlerts: (token) => unsubscribeAlerts(supabase, token),
    trackEvent: (input) => trackEvent(supabase, input),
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
  const [areaList, rows, counts] = await Promise.all([
    listAreas(supabase),
    fetchActiveProperties(supabase),
    photoCountsOrEmpty(supabase),
  ]);
  return applyActiveFilters(rows, filters, areaList)
    .sort((left, right) => compareAuctionAt(left.auction_at, right.auction_at))
    .map((property) => ({ ...attachArea(property, areaList), photo_count: counts[property.id] ?? 0 }));
}

const PHOTO_COLUMNS =
  "id, property_id, public_path, classification, subject, width, height, is_cover, sort_order, published_at";

async function listPropertyPhotos(
  supabase: SupabaseClient,
  supabaseUrl: string,
  propertyId: string,
): Promise<PropertyPhoto[]> {
  const { data, error } = await supabase
    .from("property_photos_public")
    .select(PHOTO_COLUMNS)
    .eq("property_id", propertyId)
    .order("is_cover", { ascending: false })
    .order("sort_order", { ascending: true, nullsFirst: false })
    .order("published_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new DataAccessError(error.message, { cause: error });
  const photos = (data ?? []).flatMap((row) => {
    const photo = mapPhoto(row, supabaseUrl);
    return photo ? [photo] : [];
  });
  // The query already orders rows. Sorting again keeps one rule for mock and Supabase.
  return sortPhotos(photos);
}

async function countPhotosByProperty(supabase: SupabaseClient): Promise<Record<string, number>> {
  const { data, error } = await supabase.from("property_photos_public").select("property_id");
  if (error) throw new DataAccessError(error.message, { cause: error });
  return countByProperty(
    (data ?? []).filter((row): row is { property_id: string } => typeof row.property_id === "string"),
  );
}

async function getAppraisalFacts(supabase: SupabaseClient, propertyId: string): Promise<AppraisalFacts | null> {
  const { data, error } = await supabase
    .from("property_appraisal_facts_public")
    .select(APPRAISAL_COLUMNS)
    .eq("property_id", propertyId)
    .maybeSingle();
  if (error) throw new DataAccessError(error.message, { cause: error });
  if (!data) return null;
  const facts = parseAppraisalFacts(data);
  if (!facts) console.warn("[receiver-properties] skipped appraisal facts row", { propertyId });
  return facts;
}

async function listPropertyDocuments(supabase: SupabaseClient, propertyId: string): Promise<PublicDocument[]> {
  const { data, error } = await supabase
    .from("property_documents_public")
    .select("id, doc_type, file_name")
    .eq("property_id", propertyId)
    .order("received_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new DataAccessError(error.message, { cause: error });
  return (data ?? []).flatMap((row) =>
    typeof row.id === "string" && typeof row.doc_type === "string" && typeof row.file_name === "string"
      ? [{ id: row.id, doc_type: row.doc_type, file_name: row.file_name }]
      : [],
  );
}

/** The card badge is optional. A failed count must not take the feed down. */
async function photoCountsOrEmpty(supabase: SupabaseClient): Promise<Record<string, number>> {
  try {
    return await countPhotosByProperty(supabase);
  } catch (error) {
    console.error("[receiver-properties] photo counts", error);
    return {};
  }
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

async function subscribeToAlerts(supabase: SupabaseClient, input: SubscribeInput): Promise<SubscribeResult> {
  const { error } = await supabase.rpc("subscribe_to_alerts", {
    p_email: input.email,
    p_area_ids: input.areaIds,
    p_consent_version: input.consentVersion,
    p_name: input.name,
    p_property_type: input.propertyType,
    p_min_price: input.minPrice,
    p_max_price: input.maxPrice,
    p_frequency: input.frequency,
    p_region_ids: input.regionIds,
    p_municipality_ids: input.municipalityIds,
  });
  if (error) {
    // 22023: the database rejected the input (an unknown area, for example).
    if (error.code === "22023") return { ok: false, reason: "invalid_input" };
    throw new DataAccessError(error.message, { cause: error });
  }
  return { ok: true };
}

async function confirmSubscription(supabase: SupabaseClient, token: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("confirm_subscription", { p_token: token });
  if (error) throw new DataAccessError(error.message, { cause: error });
  return data === true;
}

async function unsubscribeAlerts(supabase: SupabaseClient, token: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("unsubscribe_alerts", { p_token: token });
  if (error) {
    // 22P02: not a uuid.
    if (error.code === "22P02") return false;
    throw new DataAccessError(error.message, { cause: error });
  }
  return data === true;
}

async function trackEvent(supabase: SupabaseClient, input: SiteEventInput): Promise<void> {
  const { error } = await supabase.rpc("track_site_event", {
    p_event: input.event,
    p_property_id: input.propertyId,
    p_path: input.path,
    p_referrer_host: input.referrerHost,
  });
  if (error) throw new DataAccessError(error.message, { cause: error });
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
    // select("*") above. Naming region_id here would fail the query until
    // migration 026 is applied, so a missing key stays null.
    ...regionColumns(row),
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

/** Skips a malformed row instead of failing the whole gallery. */
function mapPhoto(row: Record<string, unknown>, supabaseUrl: string): PropertyPhoto | null {
  const id = nullableString(row.id);
  const propertyId = nullableString(row.property_id);
  const publicPath = nullableString(row.public_path);
  const classification = nullableString(row.classification);
  const width = asNumber(row.width);
  const height = asNumber(row.height);
  const publishedAt = nullableString(row.published_at);
  if (
    !id ||
    !propertyId ||
    !publicPath ||
    !publishedAt ||
    !isPhotoClassification(classification) ||
    width === null ||
    height === null ||
    width <= 0 ||
    height <= 0
  ) {
    console.warn("[receiver-properties] skipped photo row", { id });
    return null;
  }
  return {
    id,
    property_id: propertyId,
    public_path: publicPath,
    src: publicPhotoUrl(supabaseUrl, publicPath),
    classification,
    subject: nullableString(row.subject),
    width,
    height,
    is_cover: row.is_cover === true,
    sort_order: asNumber(row.sort_order),
    published_at: publishedAt,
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
