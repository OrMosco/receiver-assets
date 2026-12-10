import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CONSENT_VERSION,
  countAlertTargets,
  isConfirmToken,
  isLikelyBot,
  MAX_AREAS,
  parseSubscribeInput,
  type RawSubscribeInput,
} from "@/lib/validate";

const HAIFA = "11111111-1111-4111-8111-111111111111";
const ACRE = "22222222-2222-4222-8222-222222222222";

function raw(overrides: Partial<RawSubscribeInput> = {}): RawSubscribeInput {
  return {
    name: "",
    email: "Buyer@Example.com ",
    areaIds: [HAIFA],
    regionIds: [],
    municipalityIds: [],
    municipalityRegions: [],
    propertyType: "",
    minPrice: "",
    maxPrice: "",
    frequency: "",
    consent: "yes",
    honeypot: "",
    ...overrides,
  };
}

describe("alert signup input", () => {
  it("needs only an email, a city, and consent", () => {
    const parsed = parseSubscribeInput(raw({ areaIds: [HAIFA, ACRE, HAIFA] }));
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.deepEqual(parsed.value, {
      name: null,
      email: "buyer@example.com",
      areaIds: [HAIFA, ACRE],
      regionIds: [],
      municipalityIds: [],
      propertyType: null,
      minPrice: null,
      maxPrice: null,
      frequency: "immediate",
      consentVersion: CONSENT_VERSION,
    });
  });

  it("keeps the optional name, type, and price range", () => {
    const parsed = parseSubscribeInput(
      raw({ name: " דנה ", propertyType: "apartment", minPrice: "1,000,000", maxPrice: "₪2000000" }),
    );
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.value.name, "דנה");
    assert.equal(parsed.value.propertyType, "apartment");
    assert.equal(parsed.value.minPrice, 1_000_000);
    assert.equal(parsed.value.maxPrice, 2_000_000);
  });

  it("keeps the chosen frequency and refuses an unknown one", () => {
    const daily = parseSubscribeInput(raw({ frequency: "daily" }));
    assert.equal(daily.ok && daily.value.frequency, "daily");
    const weekly = parseSubscribeInput(raw({ frequency: "weekly" }));
    assert.equal(weekly.ok && weekly.value.frequency, "weekly");
    const hourly = parseSubscribeInput(raw({ frequency: "hourly" }));
    assert.equal(hourly.ok, false);
    if (!hourly.ok) assert.ok(hourly.fieldErrors.frequency);
  });

  it("refuses a signup without consent", () => {
    const parsed = parseSubscribeInput(raw({ consent: null }));
    assert.equal(parsed.ok, false);
    if (parsed.ok) return;
    assert.ok(parsed.fieldErrors.consent);
  });

  it("reports each bad field", () => {
    const parsed = parseSubscribeInput(
      raw({ email: "nope", areaIds: [], propertyType: "castle", minPrice: "5", maxPrice: "1", name: "x".repeat(201) }),
    );
    assert.equal(parsed.ok, false);
    if (parsed.ok) return;
    assert.deepEqual(Object.keys(parsed.fieldErrors).sort(), ["areaIds", "email", "maxPrice", "name", "propertyType"]);
  });

  it("refuses an area that is not a uuid and too many areas", () => {
    assert.equal(parseSubscribeInput(raw({ areaIds: ["haifa"] })).ok, false);
    const many = Array.from({ length: MAX_AREAS + 1 }, (_, index) =>
      `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    );
    assert.equal(parseSubscribeInput(raw({ areaIds: many })).ok, false);
  });

  it("accepts a region or a municipality without a city, and caps the combined targets at 30", () => {
    const regionOnly = parseSubscribeInput(raw({ areaIds: [], regionIds: ["haifa"] }));
    assert.equal(regionOnly.ok, true);
    if (regionOnly.ok) assert.deepEqual(regionOnly.value.regionIds, ["haifa"]);

    const municipalityOnly = parseSubscribeInput(raw({ areaIds: [], municipalityIds: [HAIFA] }));
    assert.equal(municipalityOnly.ok, true);
    if (municipalityOnly.ok) assert.deepEqual(municipalityOnly.value.municipalityIds, [HAIFA]);

    const mixed = parseSubscribeInput(
      raw({ areaIds: [HAIFA], regionIds: ["tel_aviv"], municipalityIds: [ACRE] }),
    );
    assert.equal(mixed.ok, true);

    const none = parseSubscribeInput(raw({ areaIds: [], regionIds: [], municipalityIds: [] }));
    assert.equal(none.ok, false);
    if (!none.ok) assert.equal(none.fieldErrors.areaIds, "יש לבחור לפחות עיר, אזור או רשות.");

    const tooMany = parseSubscribeInput(
      raw({
        areaIds: Array.from({ length: 20 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`),
        regionIds: Array.from({ length: 11 }, (_, index) => `region_${index}`),
      }),
    );
    assert.equal(tooMany.ok, false);
    if (!tooMany.ok) assert.equal(tooMany.fieldErrors.areaIds, `אפשר לבחור עד ${MAX_AREAS} יעדים.`);

    const narrowed = parseSubscribeInput(
      raw({
        areaIds: [],
        regionIds: ["haifa", "tel_aviv"],
        municipalityIds: [HAIFA],
        municipalityRegions: [`${HAIFA}:haifa`],
      }),
    );
    assert.equal(narrowed.ok, true);
    if (narrowed.ok) {
      assert.equal(
        countAlertTargets(narrowed.value.areaIds, narrowed.value.regionIds, narrowed.value.municipalityIds, {
          [HAIFA]: "haifa",
        }),
        2,
      );
    }

    const badRegion = parseSubscribeInput(raw({ areaIds: [], regionIds: ["תל אביב"] }));
    assert.equal(badRegion.ok, false);
    if (!badRegion.ok) assert.equal(badRegion.fieldErrors.regionIds, "אחד האזורים שנבחרו אינו מוכר.");

    const badMunicipality = parseSubscribeInput(raw({ areaIds: [], municipalityIds: ["not-a-uuid"] }));
    assert.equal(badMunicipality.ok, false);
    if (!badMunicipality.ok) assert.equal(badMunicipality.fieldErrors.municipalityIds, "אחת הרשויות שנבחרו אינה מוכרת.");
  });

  it("does not collect a phone number", () => {
    const parsed = parseSubscribeInput(raw());
    assert.equal(parsed.ok && "phone" in parsed.value, false);
  });

  it("flags a filled spam trap", () => {
    assert.equal(isLikelyBot({ honeypot: "" }), false);
    assert.equal(isLikelyBot({ honeypot: null }), false);
    assert.equal(isLikelyBot({ honeypot: "https://spam.example" }), true);
  });

  it("accepts only 64-hex confirmation tokens", () => {
    assert.equal(isConfirmToken("a".repeat(64)), true);
    assert.equal(isConfirmToken("A".repeat(64)), false);
    assert.equal(isConfirmToken("a".repeat(63)), false);
    assert.equal(isConfirmToken(null), false);
  });
});
