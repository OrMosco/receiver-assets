import type { AppraisalFacts } from "@/lib/appraisal";
import type {
  Area,
  PropertyPhoto,
  PropertyWithDaysLeft,
  ReceiverPublic,
  Subscriber,
  SubscriberPreference,
} from "@/lib/types";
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

export type CreateSubscriberResult =
  | { ok: true; subscriber: Subscriber; preferences: SubscriberPreference[] }
  | { ok: false; reason: "duplicate_email" | "unknown_area" };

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
  createSubscriber(input: SubscribeInput): Promise<CreateSubscriberResult>;
}

export class DataAccessError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "DataAccessError";
  }
}
