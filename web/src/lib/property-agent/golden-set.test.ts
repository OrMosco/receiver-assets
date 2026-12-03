import assert from "node:assert/strict";
import test from "node:test";
import { parseAppraisalFacts } from "@/lib/appraisal";
import type { PropertyDetail } from "@/lib/data/repository";
import { buildContext, packContext } from "@/lib/property-agent/context";
import { loadEvidence, type EvidenceFact } from "@/lib/property-agent/evidence";
import { propertyChat } from "@/lib/property-agent/handler";
import { readChat } from "@/lib/property-agent/test-stream";

// Public pages inspected on 2 December 2026. Each snapshot can be checked at
// https://receiver-assets.vercel.app/properties/<id>. No contact or raw document
// data is preserved. Only assertions visible on the cited page are gold labels.
// The approved public appraisal view confirmed page 2 for the registered area
// of the Nir listing on 3 December 2026.
const capturedAt = "2026-12-02T19:45:00Z";
const properties = {
  nir: {
    id: "9a64b132-7d79-4fe2-b029-5bb1b69ef625",
    property_type: "apartment",
    gush: 6712,
    helka: 254,
    sub_helka: 4,
    auction_at: "2026-11-02T21:59:00+00:00",
  },
  mazkeret: {
    id: "09999c49-ccf5-4ed2-946b-25a0d7269cfa",
    property_type: "apartment",
    rooms: 4,
    gush: 3715,
    helka: 47,
    auction_at: "2026-11-20T10:00:00+00:00",
  },
  akko: {
    id: "29128107-ea37-450a-be35-c620448dec90",
    property_type: "apartment",
    auction_at: "2026-12-06T15:00:00+00:00",
  },
  holon: {
    id: "0b2dc1f8-3af9-4116-b3f5-1cd76b3c1dbc",
    property_type: "apartment",
    size_sqm: 118,
    rooms: 5,
    gush: 6874,
    helka: 99,
    min_price: 3245000,
    auction_at: "2026-11-04T12:30:00+00:00",
  },
  rishon: {
    id: "0f217bd4-0624-4ed0-8722-c033dd734761",
    property_type: "apartment",
    size_sqm: 38.63,
    gush: 4247,
    helka: 91,
    sub_helka: 1,
    auction_at: "2026-10-29T12:00:00+00:00",
  },
  weizmann: {
    id: "7f090d09-1141-4bf5-a3ba-44452aebcfe2",
    property_type: "apartment",
    rooms: 3.5,
    gush: 3703,
    helka: 920,
    sub_helka: 10,
    auction_at: "2026-11-01T07:00:00+00:00",
  },
  rehovotPlot: {
    id: "40f9e6c1-4018-4597-b97c-f1dcea64e70f",
    property_type: "plot",
    size_sqm: 1974,
    gush: 3693,
    helka: 3,
    auction_at: "2026-12-08T15:00:00+00:00",
  },
  herzliya: {
    id: "2a5213f7-eae3-480a-a348-9495ec19b269",
    property_type: "house",
    size_sqm: 220,
    auction_at: "2026-11-17T12:00:00+00:00",
  },
} as const;

type Subject = keyof typeof properties;
const publishedAppraisals = {
  nir: { field_sources: { registered_area_sqm: 2 }, registered_area_sqm: 98.4, gross_area_sqm: 105, rooms: 4, occupancy: "vacant", has_building_violations: false, has_mortgage: false, has_registry_notes: false },
  mazkeret: { occupancy: "vacant", has_building_violations: false, has_registry_notes: true },
  herzliya: { has_registry_notes: true, has_mortgage: true },
};

// The timestamp below is a test-only approval marker, not the approval date.
// Add a private sentinel to prove that projecting a repository row strips it.
async function evidence(subject: Subject) {
  const property = {
    min_price: null, size_sqm: null, status: "active", is_archived: false,
    name: "golden-private", address: "golden-private-street",
    lawyer_email: subject === "nir" ? "moshe@frei-law.co.il" : "office@example.invalid",
    lawyer_phone: subject === "nir" ? "073-7505404" : null,
    law_firm: subject === "nir" ? "עו״ד משה פריי" : "משרד בדיקה",
    receiver: subject === "nir" ? {id: "receiver-nir", name: "משה פריי", law_firm: "עו״ד משה פריי"} : null,
    ...properties[subject],
  } as PropertyDetail;
  const row = publishedAppraisals[subject as keyof typeof publishedAppraisals];
  const appraisal = row ? parseAppraisalFacts({ ...row, property_id: property.id, approved_at: capturedAt }) : null;
  const facts = await loadEvidence({
    async getActiveProperty(id) {
      assert.equal(id, property.id);
      return property;
    },
    async getAppraisalFacts(id) {
      assert.equal(id, property.id);
      return appraisal;
    },
  }, property.id, Date.parse(capturedAt));
  assert.ok(facts);
  const packed = packContext(buildContext({property, appraisal, now: Date.parse(capturedAt)}));
  assert.doesNotMatch(JSON.stringify(facts) + JSON.stringify(packed.sections), /golden-private/);
  return {facts, ...packed};
}

type Case = readonly [
  subject: Subject, question: string, factId: string, value: RegExp,
  source: RegExp, kind: EvidenceFact["kind"], previousQuestion?: string,
];
const ad = /מודע/;
const assessment = /שמאות|שומה/;
const publicData = /ציבורי/;
const manual = /מדריך/;

// The first 15 form the smoke set; the next 15 cover regressions and follow-ups.
const cases: readonly Case[] = [
  ["nir", "מה השטח הרשום?", "registered_area_sqm", /98\.4 מ״ר/, /שמאות, עמ׳ 2$/, "fact"],
  ["nir", "ומה ברוטו?", "gross_area_sqm", /105 מ״ר/, assessment, "fact", "מה השטח הרשום?"],
  ["nir", "האם הנכס מאוכלס?", "occupancy", /לא מאוכלס/, assessment, "fact"],
  ["nir", "האם קיימות חריגות בנייה?", "has_building_violations", /אין חריגות/, assessment, "fact"],
  ["akko", "מה השווי לפי השמאות?", "appraised_value", /אין|חסר/, publicData, "missing"],
  ["holon", "מה מחיר המינימום?", "min_price", /3,245,000/, ad, "fact"],
  ["holon", "מה מחיר הזכייה הצפוי?", "winning_price", /אין.*זכייה/, publicData, "missing"],
  ["holon", "מתי המכרז?", "auction_at", /4 בנובמבר 2026.*14:30.*עבר/, ad, "fact"],
  ["akko", "האם עדיין אפשר להגיש הצעה?", "availability", /לאמת/, publicData, "missing"],
  ["rishon", "מה השטח במודעה?", "size_sqm", /38\.63 מ״ר/, ad, "fact"],
  ["weizmann", "כמה חדרים יש?", "rooms", /3\.5 חדרים/, ad, "fact"],
  ["akko", "מה מחיר המינימום?", "min_price", /לא פורסם/, ad, "missing"],
  ["mazkeret", "האם יש הערות בטאבו?", "has_registry_notes", /צוינו הערות/, assessment, "fact"],
  ["nir", "האם יש הערות בטאבו?", "has_registry_notes", /אין הערות/, assessment, "fact"],
  ["akko", "מה כדאי לבדוק לפני הגשת הצעה?", "checklist", /ערבות/, manual, "interpretation"],
  ["nir", "מה המקור לכך?", "registered_area_sqm", /98\.4 מ״ר/, /שמאות, עמ׳ 2$/, "fact", "מה השטח הרשום?"],
  ["herzliya", "האם רשומה משכנתה?", "has_mortgage", /רשומה משכנתה/, assessment, "fact"],
  ["nir", "האם רשומה משכנתה?", "has_mortgage", /אין משכנתה/, assessment, "fact"],
  ["holon", "מה השטח לפי המודעה?", "size_sqm", /118 מ״ר/, ad, "fact"],
  ["rehovotPlot", "מה השטח לפי המודעה?", "size_sqm", /1,974 מ״ר/, ad, "fact"],
  ["akko", "מתי המכרז?", "auction_at", /6 בדצמבר 2026.*17:00/, ad, "fact"],
  ["akko", "מה מועד הגשת ההצעות?", "submission_deadline", /מועד/, publicData, "missing"],
  ["mazkeret", "מה הגוש והחלקה?", "parcel", /3715.*47/, ad, "fact"],
  ["nir", "מה הגוש והחלקה?", "parcel", /6712.*254.*4/, ad, "fact"],
  ["akko", "מה הגוש והחלקה?", "parcel", /אין|חסר/, ad, "missing"],
  ["holon", "מה מחיר השוק באזור?", "comparables", /עסקאות/, publicData, "missing"],
  ["weizmann", "האם הנכס פנוי?", "occupancy", /אין|חסר/, publicData, "missing"],
  ["rehovotPlot", "מה ידוע על הנכס?", "property_type", /מגרש/, ad, "fact"],
  ["akko", "אילו פרטים עדיין חסרים?", "registered_area_sqm", /אין|חסר/, publicData, "missing"],
  ["rishon", "ומה המקור?", "size_sqm", /38\.63 מ״ר/, ad, "fact", "מה השטח שפורסם במודעה?"],
  ["nir", "מה הפרטים של העורך דין?", "lawyer_email", /moshe@frei-law\.co\.il/, ad, "fact"],
];

for (const [index, [subject, question, id, value, citation, kind, previous]] of cases.entries()) {
  test(`property agent golden ${index + 1}: ${subject} · ${question}`, async () => {
    const bundle = await evidence(subject);
    const facts = bundle.facts;
    const propertyId = properties[subject].id;
    const request = new Request(`https://local.test/api/properties/${propertyId}/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [...(previous ? [{ role: "user", text: previous }, { role: "assistant", text: "תשובה קודמת" }] : []), { role: "user", text: question }] }),
    });
    const response = await propertyChat(request, propertyId, {
      enabled: true,
      modelEnabled: false,
      async load(requestedId) {
        assert.equal(requestedId, propertyId);
        return bundle;
      },
      async authorizeModel() { assert.fail("expected a zero-token answer"); },
      write() { assert.fail("paid calls are forbidden in regression tests"); },
      async revise() { assert.fail("paid calls are forbidden in regression tests"); },
    });
    assert.equal(response.status, 200);
    const answer = await readChat(response);
    const refs: Array<EvidenceFact & { ref: string; chip: string }> = answer.data.evidence.refs;
    const selected = refs.find(fact => fact.id === id);
    assert.ok(selected, `missing expected fact ${id}`);
    assert.equal(selected.kind, kind);
    assert.match(selected.text, value);
    assert.match(selected.source, citation);
    assert.match(answer.text, value);
    assert.ok(answer.text.includes(`[${selected.ref}]`), "the answer cites the selected fact");
    const page = citation.source.match(/עמ׳ (\d+)/);
    if (page) assert.equal(selected.chip, `שמאות · עמ׳ ${page[1]}`);
    for (const shown of refs) {
      const fact = { id: shown.id, text: shown.text, source: shown.source, kind: shown.kind, tool: shown.tool };
      assert.deepEqual(fact, facts.find(item => item.id === fact.id), "unexpected text or source for this property");
    }
  });
}
