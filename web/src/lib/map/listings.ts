/**
 * Fifteen Tel Aviv rows for the map mock.
 * Each row is a `properties_with_days_left` record (PR 22 adds `lat` and `lng`
 * on that view) plus the list item's `area`. `sale_kind` is mock-only: the view
 * has no column for מכרז versus מכר רגיל. These rows are not the live feed.
 */

import { fixtureAreas, fixtureReceivers, SEED_TIMESTAMP } from "@/lib/fixtures";
import { daysLeft, daysToAuction, expiresAtFromScanned } from "@/lib/days";
import { dedupKey, normalizeAddress } from "@/lib/normalize";
import type { PropertyListItem } from "@/lib/data/repository";
import type { PropertyType } from "@/lib/types";

export const saleKinds = ["tender", "regular"] as const;
export type SaleKind = (typeof saleKinds)[number];

export const saleKindLabels: Record<SaleKind, string> = {
  tender: "מכרז",
  regular: "מכר רגיל",
};

export function saleKindLabel(kind: SaleKind): string {
  return saleKindLabels[kind];
}

export type MapListing = PropertyListItem & {
  lat: number;
  lng: number;
  sale_kind: SaleKind;
};

export type PropertyFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: { id: string };
  }>;
};

const telAviv = fixtureAreas[0];
const florentin = fixtureAreas[1];
const dana = fixtureReceivers[0];
const amir = fixtureReceivers[1];

type Seed = {
  n: number;
  name: string;
  address: string;
  area: "florentin" | "city";
  property_type: PropertyType;
  sale_kind: SaleKind;
  lat: number;
  lng: number;
  size_sqm: number | null;
  rooms: number | null;
  gush: number | null;
  helka: number | null;
  sub_helka?: number | null;
  min_price: number | null;
  auction_at: string | null;
  receiver: "dana" | "amir";
  market_comparison?: string | null;
  avg_price_per_sqm?: number | null;
  recommended_bid?: number | null;
};

const seeds: readonly Seed[] = [
  {
    n: 1,
    name: "דירת 3.5 חדרים בפלורנטין",
    address: "הרצל 12, פלורנטין, תל אביב-יפו",
    area: "florentin",
    property_type: "apartment",
    sale_kind: "tender",
    lat: 32.0554,
    lng: 34.769,
    size_sqm: 78,
    rooms: 3.5,
    gush: 6904,
    helka: 12,
    sub_helka: 2,
    min_price: 1_450_000,
    auction_at: "2026-11-15T11:00:00+02:00",
    receiver: "dana",
    market_comparison: "עסקאות דומות בפלורנטין נסגרו ב-1.6 עד 1.9 מיליון ש״ח",
    avg_price_per_sqm: 20_500,
    recommended_bid: 1_500_000,
  },
  {
    n: 2,
    name: "דירת 2 חדרים ברחוב וולפסון",
    address: "וולפסון 18, פלורנטין, תל אביב-יפו",
    area: "florentin",
    property_type: "apartment",
    sale_kind: "tender",
    lat: 32.0566,
    lng: 34.7706,
    size_sqm: 54,
    rooms: 2,
    gush: 6904,
    helka: 18,
    min_price: 1_180_000,
    auction_at: "2026-11-22T10:00:00+02:00",
    receiver: "dana",
  },
  {
    n: 3,
    name: "דירת 4 חדרים באברבנאל",
    address: "אברבנאל 45, פלורנטין, תל אביב-יפו",
    area: "florentin",
    property_type: "apartment",
    sale_kind: "regular",
    lat: 32.0548,
    lng: 34.7708,
    size_sqm: 102,
    rooms: 4,
    gush: 6905,
    helka: 7,
    min_price: 2_350_000,
    auction_at: null,
    receiver: "amir",
  },
  {
    n: 4,
    name: "חנות ברחוב שלמה",
    address: "שלמה 9, פלורנטין, תל אביב-יפו",
    area: "florentin",
    property_type: "commercial",
    sale_kind: "tender",
    lat: 32.0572,
    lng: 34.7688,
    size_sqm: 48,
    rooms: null,
    gush: 6903,
    helka: 21,
    min_price: 890_000,
    auction_at: "2026-12-02T12:00:00+02:00",
    receiver: "amir",
  },
  {
    n: 5,
    name: "דירת 3 חדרים ביפת",
    address: "יפת 112, יפו, תל אביב-יפו",
    area: "city",
    property_type: "apartment",
    sale_kind: "tender",
    lat: 32.0414,
    lng: 34.7472,
    size_sqm: 86,
    rooms: 3,
    gush: 7011,
    helka: 14,
    min_price: 1_620_000,
    auction_at: "2026-11-18T09:30:00+02:00",
    receiver: "dana",
  },
  {
    n: 6,
    name: "דירת 2.5 חדרים ברזיאל",
    address: "רזיאל 22, יפו, תל אביב-יפו",
    area: "city",
    property_type: "apartment",
    sale_kind: "regular",
    lat: 32.0426,
    lng: 34.7486,
    size_sqm: 67,
    rooms: 2.5,
    gush: 7012,
    helka: 4,
    min_price: 1_390_000,
    auction_at: null,
    receiver: "amir",
  },
  {
    n: 7,
    name: "בית בעג'מי",
    address: "קדם 8, עג'מי, תל אביב-יפו",
    area: "city",
    property_type: "house",
    sale_kind: "tender",
    lat: 32.041,
    lng: 34.749,
    size_sqm: 140,
    rooms: 5,
    gush: 7014,
    helka: 9,
    min_price: 3_100_000,
    auction_at: "2026-12-08T11:00:00+02:00",
    receiver: "dana",
    recommended_bid: 3_000_000,
  },
  {
    n: 8,
    name: "מגרש ביהודה מרגוזה",
    address: "יהודה מרגוזה 40, יפו, תל אביב-יפו",
    area: "city",
    property_type: "plot",
    sale_kind: "regular",
    lat: 32.043,
    lng: 34.747,
    size_sqm: 280,
    rooms: null,
    gush: 7010,
    helka: 33,
    min_price: 2_750_000,
    auction_at: null,
    receiver: "amir",
  },
  {
    n: 9,
    name: "דירת 3 חדרים בדיזנגוף",
    address: "דיזנגוף 150, תל אביב-יפו",
    area: "city",
    property_type: "apartment",
    sale_kind: "tender",
    lat: 32.0808,
    lng: 34.7736,
    size_sqm: 74,
    rooms: 3,
    gush: 7102,
    helka: 16,
    min_price: 2_480_000,
    auction_at: "2026-11-25T10:30:00+02:00",
    receiver: "dana",
    avg_price_per_sqm: 36_000,
  },
  {
    n: 10,
    name: "דירת 4 חדרים בפרישמן",
    address: "פרישמן 42, תל אביב-יפו",
    area: "city",
    property_type: "apartment",
    sale_kind: "tender",
    lat: 32.0822,
    lng: 34.7754,
    size_sqm: 110,
    rooms: 4,
    gush: 7103,
    helka: 8,
    min_price: 3_450_000,
    auction_at: "2026-12-01T09:00:00+02:00",
    receiver: "amir",
  },
  {
    n: 11,
    name: "סטודיו בבן יהודה",
    address: "בן יהודה 90, תל אביב-יפו",
    area: "city",
    property_type: "apartment",
    sale_kind: "regular",
    lat: 32.0802,
    lng: 34.775,
    size_sqm: 38,
    rooms: 1,
    gush: 7101,
    helka: 22,
    min_price: 1_720_000,
    auction_at: null,
    receiver: "dana",
  },
  {
    n: 12,
    name: "משרד בגורדון",
    address: "גורדון 18, תל אביב-יפו",
    area: "city",
    property_type: "commercial",
    sale_kind: "tender",
    lat: 32.0826,
    lng: 34.7738,
    size_sqm: 62,
    rooms: null,
    gush: 7104,
    helka: 11,
    min_price: 1_960_000,
    auction_at: "2026-11-29T13:00:00+02:00",
    receiver: "amir",
  },
  {
    n: 13,
    name: "דירת 5 חדרים ברמת אביב",
    address: "איינשטיין 7, רמת אביב, תל אביב-יפו",
    area: "city",
    property_type: "apartment",
    sale_kind: "regular",
    lat: 32.1138,
    lng: 34.7995,
    size_sqm: 128,
    rooms: 5,
    gush: 7208,
    helka: 6,
    min_price: 4_200_000,
    auction_at: null,
    receiver: "dana",
  },
  {
    n: 14,
    name: "דירת 3 חדרים ביד אליהו",
    address: "לה גוארדיה 56, יד אליהו, תל אביב-יפו",
    area: "city",
    property_type: "apartment",
    sale_kind: "tender",
    lat: 32.0605,
    lng: 34.8045,
    size_sqm: 81,
    rooms: 3,
    gush: 7301,
    helka: 19,
    min_price: 1_540_000,
    auction_at: "2026-12-10T10:00:00+02:00",
    receiver: "amir",
  },
  {
    n: 15,
    name: "דירת 4 חדרים ליד פארק הירקון",
    address: "רוקח 80, תל אביב-יפו",
    area: "city",
    property_type: "apartment",
    sale_kind: "tender",
    lat: 32.098,
    lng: 34.789,
    size_sqm: 118,
    rooms: 4,
    gush: 7215,
    helka: 3,
    sub_helka: 1,
    min_price: 3_800_000,
    auction_at: "2026-11-20T11:30:00+02:00",
    receiver: "dana",
    recommended_bid: 3_700_000,
  },
];

function mapId(n: number): string {
  return `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

function toListing(seed: Seed, now: Date): MapListing {
  const area = seed.area === "florentin" ? florentin : telAviv;
  const receiver = seed.receiver === "dana" ? dana : amir;
  const normalized = normalizeAddress(seed.address);
  if (!normalized) throw new Error(`Blank address on map listing ${seed.n}`);
  if (telAviv.city !== "תל אביב-יפו" || florentin.city !== "תל אביב-יפו") {
    throw new Error("Tel Aviv fixture areas moved.");
  }
  return {
    id: mapId(seed.n),
    lawyer_email: receiver.email,
    lawyer_phone: receiver.phone,
    law_firm: receiver.law_firm,
    address: seed.address,
    city: "תל אביב-יפו",
    property_type: seed.property_type,
    name: seed.name,
    normalized_address: normalized,
    area_id: area.id,
    area,
    size_sqm: seed.size_sqm,
    gush: seed.gush,
    helka: seed.helka,
    sub_helka: seed.sub_helka ?? null,
    rooms: seed.rooms,
    lat: seed.lat,
    lng: seed.lng,
    min_price: seed.min_price,
    auction_at: seed.auction_at,
    market_comparison: seed.market_comparison ?? null,
    avg_price_per_sqm: seed.avg_price_per_sqm ?? null,
    recommended_bid: seed.recommended_bid ?? null,
    receiver_id: receiver.id,
    document_url: null,
    image_url: null,
    image_source: null,
    image_is_illustrative: false,
    image_captured_at: null,
    status: "active",
    scanned_at: SEED_TIMESTAMP,
    expires_at: expiresAtFromScanned(SEED_TIMESTAMP),
    is_archived: false,
    archived_at: null,
    dedup_key: dedupKey(seed.address, seed.auction_at),
    created_at: SEED_TIMESTAMP,
    updated_at: SEED_TIMESTAMP,
    days_left: daysLeft(expiresAtFromScanned(SEED_TIMESTAMP), now),
    days_to_auction: daysToAuction(seed.auction_at, now),
    sale_kind: seed.sale_kind,
  };
}

export function mockMapListings(now: Date = new Date()): MapListing[] {
  return seeds.map((seed) => toListing(seed, now));
}

export function mockMapListing(id: string, now: Date = new Date()): MapListing | null {
  return mockMapListings(now).find((listing) => listing.id === id) ?? null;
}

/** Static title. Metadata can use it without reading the clock. */
export function mockMapTitle(id: string): string | null {
  const seed = seeds.find((item) => mapId(item.n) === id);
  return seed?.name ?? null;
}

export function toPropertyFeatures(listings: readonly MapListing[]): PropertyFeatureCollection {
  return {
    type: "FeatureCollection",
    features: listings.map((listing) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [listing.lng, listing.lat] },
      properties: { id: listing.id },
    })),
  };
}

/** Meters between two WGS84 points. Used to keep clusters local to a neighborhood. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const earth = 6_371_000;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(h)));
}
