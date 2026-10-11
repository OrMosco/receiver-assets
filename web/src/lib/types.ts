/**
 * Row shapes for the public schema in `migrations/`.
 * `properties_with_days_left` is the properties row plus `days_left`.
 * Numeric columns are numbers in the app; Postgres `numeric` may arrive as a string
 * and is coerced at the Supabase boundary.
 */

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
  lawyer_email: string;
  law_firm: string;
  address: string;
  city: string;
  property_type: PropertyType;
  name: string | null;
  normalized_address: string;
  area_id: string | null;
  size_sqm: number | null;
  min_price: number | null;
  auction_at: string | null;
  market_comparison: string | null;
  avg_price_per_sqm: number | null;
  recommended_bid: number | null;
  receiver_id: string | null;
  document_url: string | null;
  status: PropertyStatus;
  scanned_at: string;
  expires_at: string;
  is_archived: boolean;
  archived_at: string | null;
  dedup_key: string;
  created_at: string;
  updated_at: string;
};

/** `properties_with_days_left`: every property column plus whole days until `expires_at`. */
export type PropertyWithDaysLeft = Property & {
  days_left: number;
};

export type Subscriber = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  preferred_channel: ContactChannel;
  signed_up_at: string;
  subscription_status: SubscriptionStatus;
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
