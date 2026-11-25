import "server-only";

import { daysLeft, daysToAuction } from "@/lib/days";
import { parseAppraisalFacts } from "@/lib/appraisal";
import {
  fixtureAppraisalFactsRows,
  fixtureAreas,
  fixturePreferences,
  fixtureProperties,
  fixtureReceivers,
  fixtureSubscribers,
} from "@/lib/fixtures";
import { applyActiveFilters, compareAreas, compareAuctionAt, type PropertyFilters } from "@/lib/query";
import { countByProperty, sortPhotos } from "@/lib/photos";
import type { Area, Property, PropertyPhoto, Receiver, Subscriber, SubscriberPreference } from "@/lib/types";
import type { SubscribeInput } from "@/lib/validate";
import type { SiteEventInput } from "@/lib/analytics";
import type { PropertyDetail, PropertyListItem, Repository, SubscribeResult } from "@/lib/data/repository";

type MockState = {
  subscribers: Subscriber[];
  preferences: SubscriberPreference[];
};

const globalForMock = globalThis as typeof globalThis & {
  __receiverPropertiesMock?: MockState;
};

function state(): MockState {
  if (!globalForMock.__receiverPropertiesMock) {
    globalForMock.__receiverPropertiesMock = {
      subscribers: fixtureSubscribers.map((row) => ({ ...row })),
      preferences: fixturePreferences.map((row) => ({ ...row })),
    };
  }
  return globalForMock.__receiverPropertiesMock;
}

function areas(): Area[] {
  return fixtureAreas.map((area) => ({ ...area })).sort(compareAreas);
}

function receivers(): Receiver[] {
  return fixtureReceivers.map((receiver) => ({ ...receiver }));
}

function properties(): Property[] {
  return fixtureProperties.map((property) => ({ ...property }));
}

/**
 * Gallery fixtures. Property …001 has several photos (cover deliberately listed
 * last, plus a null sort_order), …005 has one, every other property has none
 * (…006 shows the fallback).
 * The files are the local city photos so dev and CI need no remote host.
 */
const FLORENTIN = "50000000-0000-4000-8000-000000000001";
const WAREHOUSE = "50000000-0000-4000-8000-000000000005";
const PHOTO_TIME = "2026-10-20T08:00:00.000Z";

function fixturePhoto(
  n: number,
  propertyId: string,
  file: string,
  width: number,
  height: number,
  classification: PropertyPhoto["classification"],
  subject: string | null,
  isCover: boolean,
  sortOrder: number | null,
): PropertyPhoto {
  const id = `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  return {
    id,
    property_id: propertyId,
    public_path: `properties/${propertyId}/${file}`,
    src: `/cities/${file}`,
    classification,
    subject,
    width,
    height,
    is_cover: isCover,
    sort_order: sortOrder,
    published_at: PHOTO_TIME,
  };
}

export const fixturePhotos: readonly PropertyPhoto[] = [
  fixturePhoto(1, FLORENTIN, "jerusalem.jpg", 960, 721, "interior", "סלון", false, 1),
  fixturePhoto(2, FLORENTIN, "rishon-lezion.jpg", 960, 638, "interior", "מטבח", false, 2),
  fixturePhoto(3, FLORENTIN, "even-yehuda.jpg", 960, 540, "view", null, false, null),
  fixturePhoto(4, FLORENTIN, "acre.jpg", 960, 720, "interior", "חדר שינה", false, 3),
  fixturePhoto(5, FLORENTIN, "ness-ziona.jpg", 960, 504, "plan", null, false, 4),
  fixturePhoto(6, FLORENTIN, "tel-aviv.jpg", 960, 640, "facade", "חזית הבניין", true, null),
  fixturePhoto(7, WAREHOUSE, "nir-zvi.jpg", 960, 640, "facade", null, true, 1),
];

function toListItem(property: Property, areaList: readonly Area[], now: Date): PropertyListItem {
  return {
    ...property,
    photo_count: countByProperty(fixturePhotos)[property.id] ?? 0,
    days_left: daysLeft(property.expires_at, now),
    days_to_auction: daysToAuction(property.auction_at, now),
    area: areaList.find((area) => area.id === property.area_id) ?? null,
  };
}

export function createMockRepository(): Repository {
  return {
    async listAreas() {
      return areas();
    },

    async listActiveProperties(filters: PropertyFilters) {
      const areaList = areas();
      const now = new Date();
      return applyActiveFilters(properties(), filters, areaList)
        .sort((left, right) => compareAuctionAt(left.auction_at, right.auction_at))
        .map((property) => toListItem(property, areaList, now));
    },

    async getActiveProperty(id: string): Promise<PropertyDetail | null> {
      const property = properties().find((item) => item.id === id);
      if (!property || property.status !== "active" || property.is_archived) return null;
      const areaList = areas();
      const receiver = receivers().find((item) => item.id === property.receiver_id);
      return {
        ...toListItem(property, areaList, new Date()),
        receiver: receiver
          ? { id: receiver.id, name: receiver.name, law_firm: receiver.law_firm }
          : null,
      };
    },

    async listPropertyPhotos(propertyId: string): Promise<PropertyPhoto[]> {
      return sortPhotos(fixturePhotos.filter((photo) => photo.property_id === propertyId)).map((photo) => ({
        ...photo,
      }));
    },

    async countPhotosByProperty() {
      return countByProperty(fixturePhotos);
    },

    // Only the first fixture listing has facts, so the page is seen with and without them.
    // No fixture files exist to download, so the page shows the dash.
    async listPropertyDocuments() {
      return [];
    },

    async getAppraisalFacts(propertyId: string) {
      const row = fixtureAppraisalFactsRows.find((item) => item.property_id === propertyId);
      return row ? parseAppraisalFacts(row) : null;
    },

    // Mirrors subscribe_to_alerts (migration 020): same answer for a new and a known address,
    // a confirmed address is not changed, and nothing is confirmed until the emailed link.
    async subscribeToAlerts(input: SubscribeInput): Promise<SubscribeResult> {
      const store = state();
      const knownAreas = new Set(areas().map((area) => area.id));
      const targets = input.areaIds.length + input.regionIds.length + input.municipalityIds.length;
      if (targets === 0 || targets > 30 || input.areaIds.some((id) => !knownAreas.has(id))) {
        return { ok: false, reason: "invalid_input" };
      }
      const now = new Date().toISOString();
      const existing = store.subscribers.find((row) => row.email.toLowerCase() === input.email);
      if (existing && existing.email_confirmed_at && existing.subscription_status === "active") {
        return { ok: true };
      }
      const subscriber: Subscriber = existing ?? {
        id: crypto.randomUUID(),
        name: input.name,
        email: input.email,
        phone: null,
        preferred_channel: "email",
        signed_up_at: now,
        subscription_status: "active",
        email_confirmed_at: null,
        alert_frequency: input.frequency,
        created_at: now,
        updated_at: now,
      };
      subscriber.subscription_status = "active";
      subscriber.email_confirmed_at = null;
      subscriber.alert_frequency = input.frequency;
      subscriber.updated_at = now;
      if (!existing) store.subscribers.push(subscriber);
      store.preferences = store.preferences.filter((row) => row.subscriber_id !== subscriber.id);
      store.preferences.push(
        ...input.areaIds.map((areaId) => ({
          id: crypto.randomUUID(),
          subscriber_id: subscriber.id,
          area_id: areaId,
          address: null,
          property_type: input.propertyType,
          min_price: input.minPrice,
          max_price: input.maxPrice,
          created_at: now,
        })),
      );
      console.info("[receiver-properties] mock subscriber stored", { id: subscriber.id, areaIds: input.areaIds });
      return { ok: true };
    },

    // No mock email is sent, so no token exists to confirm or unsubscribe with.
    async confirmSubscription() {
      return false;
    },

    async unsubscribeAlerts() {
      return false;
    },

    async trackEvent(input: SiteEventInput) {
      console.info("[receiver-properties] mock event", input.event, input.propertyId ?? "");
    },
  };
}
