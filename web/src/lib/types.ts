/**
 * Row shapes for the public schema in `migrations/`.
 * `properties_with_days_left` is the properties row plus `days_left` (record expiry).
 * Migration 007 may also add image columns and `days_to_auction`. Those stay optional.
 * Numeric columns are numbers in the app; Postgres `numeric` may arrive as a string
 * and is coerced at the Supabase boundary.
 */

export const imageSources = ["street_view", "aerial", "area_photo", "uploaded"] as const;
export type ImageSource = (typeof imageSources)[number];

export const propertyTypes = ["apartment", "house", "plot", "commercial", "other"] as const;
export type PropertyType = (typeof propertyTypes)[number];

export const propertyStatuses = [
  "new",
  "pending_approval",
  "active",
  "closed",
  "not_relevant",
] as const;
export type PropertyStatus = (typeof propertyStatuses)[number];

export const contactChannels = ["email", "sms", "whatsapp"] as const;
export type ContactChannel = (typeof contactChannels)[number];

export const subscriptionStatuses = ["active", "paused", "cancelled"] as const;
export type SubscriptionStatus = (typeof subscriptionStatuses)[number];

export const alertStatuses = ["pending", "sent", "failed"] as const;
export type AlertStatus = (typeof alertStatuses)[number];

export type Area = {
  id: string;
  city: string;
  neighborhood: string | null;
  created_at: string;
};

export type Receiver = {
  id: string;
  name: string;
  law_firm: string;
  email: string;
  phone: string | null;
  created_at: string;
  updated_at: string;
};

/** `receivers_public`: the columns the anon key may read. Email and phone stay on `receivers`. */
export type ReceiverPublic = {
  id: string;
  name: string;
  law_firm: string;
};

export type Property = {
  id: string;
  /** At least one of `lawyer_email` and `lawyer_phone` is set. */
  lawyer_email: string | null;
  lawyer_phone: string | null;
  law_firm: string;
  address: string;
  city: string;
  property_type: PropertyType;
  name: string | null;
  normalized_address: string;
  area_id: string | null;
  size_sqm: number | null;
  /**
   * Land registry from migration 009: integer גוש, חלקה, and תת-חלקה, plus
   * rooms numeric(3,1). All nullable. A missing key still maps to null.
   */
  gush?: number | null;
  helka?: number | null;
  sub_helka?: number | null;
  rooms?: number | null;
  /**
   * WGS84 point from migration 016. One point per property. The parcel
   * polygon is not stored. Absent until that migration is applied.
   */
  lat?: number | null;
  lng?: number | null;
  /**
   * Region and municipality from migration 026. Optional until that migration
   * is applied: a missing column stays null and the map uses point-in-polygon.
   */
  region_id?: string | null;
  municipality_id?: string | null;
  min_price: number | null;
  auction_at: string | null;
  market_comparison: string | null;
  avg_price_per_sqm: number | null;
  recommended_bid: number | null;
  receiver_id: string | null;
  document_url: string | null;
  /**
   * Optional until migration 007. Absent columns stay null and the card
   * draws a per-type illustration.
   */
  image_url: string | null;
  image_source: ImageSource | null;
  image_is_illustrative: boolean;
  image_captured_at: string | null;
  status: PropertyStatus;
  scanned_at: string;
  expires_at: string;
  is_archived: boolean;
  archived_at: string | null;
  dedup_key: string;
  created_at: string;
  updated_at: string;
};

/**
 * `properties_with_days_left`: property columns, `days_left` until record expiry,
 * and optional `days_to_auction` until `auction_at` (migration 007).
 */
export type PropertyWithDaysLeft = Property & {
  days_left: number;
  days_to_auction: number | null;
};

export type Subscriber = {
  id: string;
  /** Optional since migration 020. */
  name: string | null;
  email: string;
  phone: string | null;
  preferred_channel: ContactChannel;
  signed_up_at: string;
  subscription_status: SubscriptionStatus;
  /** Null until the person clicks the emailed confirmation link (migration 020). */
  email_confirmed_at: string | null;
  /** How often alert emails go out (migration 022). */
  alert_frequency: "immediate" | "daily" | "weekly";
  created_at: string;
  updated_at: string;
};

export type SubscriberPreference = {
  id: string;
  subscriber_id: string;
  area_id: string | null;
  address: string | null;
  property_type: PropertyType | null;
  min_price: number | null;
  max_price: number | null;
  created_at: string;
};

export type Alert = {
  id: string;
  property_id: string;
  subscriber_id: string;
  channel: ContactChannel;
  status: AlertStatus;
  sent_at: string | null;
  created_at: string;
};

export function isImageSource(value: string | null | undefined): value is ImageSource {
  return imageSources.some((source) => source === value);
}

export function isPropertyType(value: string | null | undefined): value is PropertyType {
  return propertyTypes.some((type) => type === value);
}

export function isPropertyStatus(value: string | null | undefined): value is PropertyStatus {
  return propertyStatuses.some((status) => status === value);
}

export function isContactChannel(value: string | null | undefined): value is ContactChannel {
  return contactChannels.some((channel) => channel === value);
}

export function isSubscriptionStatus(
  value: string | null | undefined,
): value is SubscriptionStatus {
  return subscriptionStatuses.some((status) => status === value);
}

/** `property_photos_public.classification`. `junk` never reaches the public view, but stays typed. */
export const photoClassifications = ["facade", "interior", "view", "plan", "map", "junk"] as const;
export type PhotoClassification = (typeof photoClassifications)[number];

export function isPhotoClassification(value: string | null | undefined): value is PhotoClassification {
  return photoClassifications.some((item) => item === value);
}

/**
 * One approved photo from `property_photos_public` (migration 017), plus `src`,
 * the absolute public URL resolved on the server so client code never reads env.
 */
export type PropertyPhoto = {
  id: string;
  property_id: string;
  public_path: string;
  src: string;
  classification: PhotoClassification;
  subject: string | null;
  width: number;
  height: number;
  is_cover: boolean;
  sort_order: number | null;
  published_at: string;
};
