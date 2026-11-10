import type { AppraisalFacts } from "@/lib/appraisal";
import type { PublicDocument } from "@/lib/property-detail";
import type { SiteEventInput } from "@/lib/analytics";
import type { Area, PropertyPhoto, PropertyWithDaysLeft, ReceiverPublic } from "@/lib/types";
import type { PropertyFilters } from "@/lib/query";
import type { SubscribeInput } from "@/lib/validate";

export type PropertyListItem = PropertyWithDaysLeft & {
  area: Area | null;
  /** Approved photos in `property_photos_public`. Absent or 0 when unknown. */
  photo_count?: number;
};

export type PropertyDetail = PropertyListItem & {
  receiver: ReceiverPublic | null;
};

/**
 * Signup through subscribe_to_alerts (migration 020). There is no
 * "already registered" answer: a known address gets the same result as a new one.
 */
export type SubscribeResult = { ok: true } | { ok: false; reason: "invalid_input" };

export interface Repository {
  listAreas(): Promise<Area[]>;
  listActiveProperties(filters: PropertyFilters): Promise<PropertyListItem[]>;
  getActiveProperty(id: string): Promise<PropertyDetail | null>;
  /** Approved photos for one property, cover first. Read-only, anon, `property_photos_public`. */
  listPropertyPhotos(propertyId: string): Promise<PropertyPhoto[]>;
  /** Photo count per property id, from one query over the whole view. */
  countPhotosByProperty(): Promise<Record<string, number>>;
  /**
   * Approved appraisal facts for one property, or null when none are approved.
   * Read-only, anon, `property_appraisal_facts_public` (migration 019).
   */
  getAppraisalFacts(propertyId: string): Promise<AppraisalFacts | null>;
  /** Approved documents for one property, oldest first. Read-only, anon, `property_documents_public` (migration 012). */
  listPropertyDocuments(propertyId: string): Promise<PublicDocument[]>;
  /** Alert signup. Stores an unconfirmed subscriber; alerts start after the emailed confirmation. */
  subscribeToAlerts(input: SubscribeInput): Promise<SubscribeResult>;
  /** The confirmation link. True when the token was valid and is now spent. */
  confirmSubscription(token: string): Promise<boolean>;
  /** The unsubscribe link. True for a known token, including one already used. */
  unsubscribeAlerts(token: string): Promise<boolean>;
  /** One analytics event (migration 021). Events about a listing that is not public are dropped by the database. */
  trackEvent(input: SiteEventInput): Promise<void>;
}

export class DataAccessError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "DataAccessError";
  }
}
