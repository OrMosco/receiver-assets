/**
 * Typed copy of `db/dev/seed.sql`.
 *
 * The SQL defaults `scanned_at`, `created_at`, and `signed_up_at` to `now()` and
 * a trigger fills `normalized_address`, `dedup_key`, `expires_at`, and `archived_at`.
 * Here `scanned_at` is fixed at 1 Oct 2026 06:00 UTC so `expires_at` (plus 30 days)
 * and `days_left` stay reproducible. Auction timestamps match the seed.
 *
 * The Florentin apartment is `active`, plus two web-only active listings used to
 * check that grid cards stay the same height. Those two are not in `db/dev/seed.sql`.
 * The Haifa house, Jerusalem shop, and Beer Sheva plot stay out of the feed.
 */

import { expiresAtFromScanned } from "@/lib/days";
import { dedupKey, normalizeAddress } from "@/lib/normalize";
import type {
  Area,
  Property,
  PropertyStatus,
  PropertyType,
  Receiver,
  Subscriber,
  SubscriberPreference,
} from "@/lib/types";

export const SEED_TIMESTAMP = "2026-10-01T06:00:00.000Z";
const EXPIRES_AT = expiresAtFromScanned(SEED_TIMESTAMP);

export const fixtureAreas = [
  area("10000000-0000-4000-8000-000000000001", "תל אביב-יפו", null),
  area("10000000-0000-4000-8000-000000000002", "תל אביב-יפו", "פלורנטין"),
  area("10000000-0000-4000-8000-000000000003", "ירושלים", null),
  area("10000000-0000-4000-8000-000000000004", "חיפה", null),
  area("10000000-0000-4000-8000-000000000005", "באר שבע", null),
] as const satisfies readonly Area[];

export const fixtureReceivers = [
  receiver(
    "20000000-0000-4000-8000-000000000001",
    'עו"ד דנה לוי',
    "לוי, חדד ושות'",
    "dana@levi-law.example",
    "03-1234567",
  ),
  receiver(
    "20000000-0000-4000-8000-000000000002",
    'עו"ד אמיר חדד',
    "חדד ושות'",
    "amir@hadad-law.example",
    "04-7654321",
  ),
] as const satisfies readonly Receiver[];

export const fixtureSubscribers = [
  subscriber(
    "30000000-0000-4000-8000-000000000001",
    "מיכל אברהם",
    "michal@example.com",
    "052-1111111",
    "email",
    "active",
  ),
  subscriber(
    "30000000-0000-4000-8000-000000000002",
    "יונתן מזרחי",
    "yonatan@example.com",
    "054-2222222",
    "whatsapp",
    "active",
  ),
  subscriber(
    "30000000-0000-4000-8000-000000000003",
    "נועה ברק",
    "noa@example.com",
    "050-3333333",
    "sms",
    "paused",
  ),
] as const satisfies readonly Subscriber[];

export const fixturePreferences = [
  preference({
    id: "40000000-0000-4000-8000-000000000001",
    subscriber_id: "30000000-0000-4000-8000-000000000001",
    area_id: "10000000-0000-4000-8000-000000000001",
    address: null,
    property_type: "apartment",
    min_price: null,
    max_price: 2_000_000,
  }),
  preference({
    id: "40000000-0000-4000-8000-000000000002",
    subscriber_id: "30000000-0000-4000-8000-000000000002",
    area_id: "10000000-0000-4000-8000-000000000004",
    address: null,
    property_type: null,
    min_price: null,
    max_price: null,
  }),
  preference({
    id: "40000000-0000-4000-8000-000000000003",
    subscriber_id: "30000000-0000-4000-8000-000000000002",
    area_id: null,
    address: "הרצל 15, חיפה",
    property_type: null,
    min_price: null,
    max_price: null,
  }),
  preference({
    id: "40000000-0000-4000-8000-000000000004",
    subscriber_id: "30000000-0000-4000-8000-000000000003",
    area_id: "10000000-0000-4000-8000-000000000003",
    address: null,
    property_type: null,
    min_price: null,
    max_price: null,
  }),
] as const satisfies readonly SubscriberPreference[];

export const fixtureProperties = [
  property({
    id: "50000000-0000-4000-8000-000000000001",
    lawyer_email: "dana@levi-law.example",
    law_firm: "לוי, חדד ושות'",
    name: "דירת 3 חדרים בפלורנטין",
    address: "הרצל 12, פלורנטין, תל אביב-יפו",
    city: "תל אביב-יפו",
    property_type: "apartment",
    area_id: "10000000-0000-4000-8000-000000000002",
    size_sqm: 78,
    gush: 6904,
    helka: 12,
    sub_helka: 2,
    rooms: 3.5,
    // A point, so the location card and the map are seen in development.
    lat: 32.0566,
    lng: 34.7703,
    min_price: 1_450_000,
    auction_at: "2026-11-15T11:00:00+02:00",
    market_comparison: "עסקאות דומות בפלורנטין נסגרו ב-1.6 עד 1.9 מיליון ש״ח",
    avg_price_per_sqm: 20_500,
    recommended_bid: 1_500_000,
    receiver_id: "20000000-0000-4000-8000-000000000001",
    document_url: "https://example.com/docs/florentin-herzl-12.pdf",
    status: "active",
  }),
  property({
    id: "50000000-0000-4000-8000-000000000002",
    lawyer_email: "amir@hadad-law.example",
    law_firm: "חדד ושות'",
    name: "בית פרטי על הכרמל",
    address: "הנשיא 40, חיפה",
    city: "חיפה",
    property_type: "house",
    area_id: "10000000-0000-4000-8000-000000000004",
    size_sqm: 160,
    min_price: 2_300_000,
    auction_at: "2026-11-20T10:00:00+02:00",
    market_comparison: null,
    avg_price_per_sqm: 18_000,
    recommended_bid: 2_200_000,
    receiver_id: "20000000-0000-4000-8000-000000000002",
    document_url: "https://example.com/docs/haifa-hanasi-40.pdf",
    status: "new",
  }),
  property({
    id: "50000000-0000-4000-8000-000000000003",
    lawyer_email: "dana@levi-law.example",
    law_firm: "לוי, חדד ושות'",
    name: "חנות ברחוב יפו",
    address: "יפו 20, ירושלים",
    city: "ירושלים",
    property_type: "commercial",
    area_id: "10000000-0000-4000-8000-000000000003",
    size_sqm: 55,
    min_price: 980_000,
    auction_at: "2026-12-01T12:00:00+02:00",
    market_comparison: null,
    avg_price_per_sqm: null,
    recommended_bid: null,
    receiver_id: "20000000-0000-4000-8000-000000000001",
    document_url: null,
    status: "pending_approval",
  }),
  property({
    id: "50000000-0000-4000-8000-000000000004",
    lawyer_email: "amir@hadad-law.example",
    law_firm: "חדד ושות'",
    name: "מגרש בשכונה ד",
    address: "רחוב הכלניות, באר שבע",
    city: "באר שבע",
    property_type: "plot",
    area_id: "10000000-0000-4000-8000-000000000005",
    size_sqm: 420,
    min_price: 640_000,
    auction_at: "2026-10-01T09:00:00+03:00",
    market_comparison: null,
    avg_price_per_sqm: null,
    recommended_bid: null,
    receiver_id: "20000000-0000-4000-8000-000000000002",
    document_url: null,
    status: "closed",
  }),
  property({
    id: "50000000-0000-4000-8000-000000000005",
    lawyer_email: "amir@hadad-law.example",
    law_firm: "חדד ושות'",
    name: "מחסן",
    address: "הנמל 3, חיפה",
    city: "חיפה",
    property_type: "commercial",
    area_id: "10000000-0000-4000-8000-000000000004",
    size_sqm: 40,
    min_price: null,
    auction_at: "2026-11-22T10:00:00+02:00",
    market_comparison: null,
    avg_price_per_sqm: null,
    recommended_bid: null,
    receiver_id: "20000000-0000-4000-8000-000000000002",
    document_url: null,
    status: "active",
  }),
  property({
    id: "50000000-0000-4000-8000-000000000006",
    lawyer_email: "dana@levi-law.example",
    law_firm: "משרד עורכי הדין כהן, לוי, חדד, מזרחי, ברק ושות' — כונסי נכסים",
    name: "דירת 5 חדרים עם מרפסת שמש",
    address: "שדרות ירושלים 128, כניסה ב, קומה 4, דירה 17, ליד גן העיר, שכונת נווה דוד המורחבת",
    city: "קריית מוצקין והסביבה המורחבת לאורך מישור החוף",
    property_type: "apartment",
    area_id: null,
    size_sqm: 132,
    gush: 7012,
    helka: 4,
    min_price: 2_100_000,
    auction_at: "2026-12-02T09:30:00+02:00",
    market_comparison: null,
    avg_price_per_sqm: null,
    recommended_bid: null,
    receiver_id: "20000000-0000-4000-8000-000000000001",
    document_url: null,
    status: "active",
  }),
] as const satisfies readonly Property[];

function area(id: string, city: string, neighborhood: string | null): Area {
  return { id, city, neighborhood, created_at: SEED_TIMESTAMP };
}

function receiver(
  id: string,
  name: string,
  lawFirm: string,
  email: string,
  phone: string | null,
): Receiver {
  return {
    id,
    name,
    law_firm: lawFirm,
    email,
    phone,
    created_at: SEED_TIMESTAMP,
    updated_at: SEED_TIMESTAMP,
  };
}

function subscriber(
  id: string,
  name: string,
  email: string,
  phone: string | null,
  preferredChannel: Subscriber["preferred_channel"],
  subscriptionStatus: Subscriber["subscription_status"],
): Subscriber {
  return {
    id,
    name,
    email,
    phone,
    preferred_channel: preferredChannel,
    signed_up_at: SEED_TIMESTAMP,
    subscription_status: subscriptionStatus,
    email_confirmed_at: SEED_TIMESTAMP,
    alert_frequency: "immediate",
    created_at: SEED_TIMESTAMP,
    updated_at: SEED_TIMESTAMP,
  };
}

function preference(row: Omit<SubscriberPreference, "created_at">): SubscriberPreference {
  return { ...row, created_at: SEED_TIMESTAMP };
}

function property(
  row: Omit<
    Property,
    | "normalized_address"
    | "dedup_key"
    | "scanned_at"
    | "expires_at"
    | "is_archived"
    | "archived_at"
    | "created_at"
    | "updated_at"
    | "image_url"
    | "image_source"
    | "image_is_illustrative"
    | "image_captured_at"
    | "lawyer_phone"
  > & {
    address: string;
    property_type: PropertyType;
    status: PropertyStatus;
    image_url?: string | null;
    image_source?: Property["image_source"];
    image_is_illustrative?: boolean;
    image_captured_at?: string | null;
    lawyer_phone?: string | null;
    gush?: number | null;
    helka?: number | null;
    sub_helka?: number | null;
    rooms?: number | null;
    lat?: number | null;
    lng?: number | null;
  },
): Property {
  const normalized = normalizeAddress(row.address);
  if (!normalized) throw new Error(`Blank address on ${row.id}`);
  return {
    ...row,
    lawyer_phone: row.lawyer_phone ?? null,
    image_url: row.image_url ?? null,
    image_source: row.image_source ?? null,
    image_is_illustrative: row.image_is_illustrative ?? false,
    image_captured_at: row.image_captured_at ?? null,
    gush: row.gush ?? null,
    helka: row.helka ?? null,
    sub_helka: row.sub_helka ?? null,
    rooms: row.rooms ?? null,
    lat: row.lat ?? null,
    lng: row.lng ?? null,
    normalized_address: normalized,
    dedup_key: dedupKey(row.address, row.auction_at),
    scanned_at: SEED_TIMESTAMP,
    expires_at: EXPIRES_AT,
    is_archived: false,
    archived_at: null,
    created_at: SEED_TIMESTAMP,
    updated_at: SEED_TIMESTAMP,
  };
}

/**
 * Published appraisal facts for the first fixture listing, shaped like a row of
 * `property_appraisal_facts_public` (numerics as strings, as PostgREST returns them).
 * Values follow a real appraisal of a 4-room flat in Petah Tikva; no names.
 */
export const fixtureAppraisalFactsRows: Record<string, unknown>[] = [
  {
    property_id: "50000000-0000-4000-8000-000000000001",
    appraisal_date: "2026-10-06",
    appraised_value: null,
    occupancy: "vacant",
    floor: 1,
    building_floors: 5,
    building_units: 16,
    rooms: "4.0",
    registered_area_sqm: "98.40",
    gross_area_sqm: "105.00",
    aspects: ["south", "west"],
    building_position: "rear",
    finish_level: "renovated",
    parking_spaces: 1,
    parking_area_sqm: "15.00",
    storage_area_sqm: "9.70",
    year_built: null,
    tama38_year: 2018,
    has_elevator: true,
    has_mortgage: false,
    has_registry_notes: false,
    has_building_violations: false,
    completion_certificate_year: 2018,
    checks: [
      { group: "finish", label: "ריצוף גרניט פורצלן", status: "yes", page: 6 },
      { group: "finish", label: "חיפוי חדרי רחצה: גרניט פורצלן", status: "yes", page: 6 },
      { group: "finish", label: "מטבח: ארונות עליונים ותחתונים", status: "yes", page: 6 },
      { group: "finish", label: "משטח שיש קיסר", status: "yes", page: 6 },
      { group: "finish", label: "חלונות אלומיניום ותריסים", status: "yes", page: 6 },
      { group: "finish", label: "דלת פלדלת", status: "yes", page: 6 },
      { group: "finish", label: "מזגנים מפוצלים", status: "yes", page: 6 },
      { group: "finish", label: "מזגן מרכזי", status: "no", page: 6 },
    ],
    extras: [
      { group: "legal", label: "חלק ברכוש המשותף", value: "24/440", page: 13 },
      { group: "legal", label: "זיקת הנאה", value: "מעבר ומפרץ חניה, 67 מ״ר", page: 13 },
      { group: "planning", label: "תכנון", value: "אזור מגורים ב׳, תוכנית מתאר כוללנית בתכנון", page: 11 },
    ],
    field_sources: { occupancy: 2, floor: 6, registered_area_sqm: 6, has_mortgage: 13 },
    approved_at: "2026-11-08T12:00:00Z",
  },
];
