import "server-only";

import { daysLeft, daysToAuction } from "@/lib/days";
import {
  fixtureAreas,
  fixturePreferences,
  fixtureProperties,
  fixtureReceivers,
  fixtureSubscribers,
} from "@/lib/fixtures";
import { applyActiveFilters, compareAreas, compareAuctionAt, type PropertyFilters } from "@/lib/query";
import type { Area, Property, Receiver, Subscriber, SubscriberPreference } from "@/lib/types";
import type { SubscribeInput } from "@/lib/validate";
import type { CreateSubscriberResult, PropertyDetail, PropertyListItem, Repository } from "@/lib/data/repository";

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

function toListItem(property: Property, areaList: readonly Area[], now: Date): PropertyListItem {
  return {
    ...property,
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

    async createSubscriber(input: SubscribeInput): Promise<CreateSubscriberResult> {
      const store = state();
      const knownAreas = new Set(areas().map((area) => area.id));
      if (input.areaIds.some((id) => !knownAreas.has(id))) {
        return { ok: false, reason: "unknown_area" };
      }
      if (store.subscribers.some((subscriber) => subscriber.email === input.email)) {
        return { ok: false, reason: "duplicate_email" };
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

      store.subscribers.push(subscriber);
      store.preferences.push(...preferences);
      console.info("[receiver-properties] mock subscriber stored", {
        id: subscriber.id,
        email: subscriber.email,
        areaIds: input.areaIds,
        propertyType: input.propertyType,
        minPrice: input.minPrice,
        maxPrice: input.maxPrice,
      });

      return { ok: true, subscriber, preferences };
    },
  };
}
