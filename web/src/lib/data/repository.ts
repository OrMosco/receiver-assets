import type {
  Area,
  PropertyWithDaysLeft,
  ReceiverPublic,
  Subscriber,
  SubscriberPreference,
} from "@/lib/types";
import type { PropertyFilters } from "@/lib/query";
import type { SubscribeInput } from "@/lib/validate";

export type PropertyListItem = PropertyWithDaysLeft & {
  area: Area | null;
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
  createSubscriber(input: SubscribeInput): Promise<CreateSubscriberResult>;
}

export class DataAccessError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "DataAccessError";
  }
}
