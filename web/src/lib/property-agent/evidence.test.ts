import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAppraisalFacts } from "@/lib/appraisal";
import { fixtureProperties, fixtureAppraisalFactsRows, fixtureAreas } from "@/lib/fixtures";
import { loadEvidence, selectEvidence } from "@/lib/property-agent/evidence";

const property = {
  ...fixtureProperties[0],
  status: "active" as const, is_archived: false, days_left: 1, days_to_auction: 1, receiver: null,
  area: fixtureAreas[0], name: "DO_NOT_EXPOSE", address: "DO_NOT_EXPOSE", document_url: "DO_NOT_EXPOSE",
  size_sqm: 150, rooms: 2, auction_at: "2026-01-02T09:00:00Z",
};
const appraisal = parseAppraisalFacts({ ...fixtureAppraisalFactsRows[0], property_id: property.id })!;
const repo = {
  getActiveProperty: async () => property,
  getAppraisalFacts: async () => appraisal,
};

test("answers preserve source page, units, disagreement and a zero or negative finding", async () => {
  const facts = (await loadEvidence(repo, property.id))!;
  const selected = selectEvidence(facts, ["size_sqm", "rooms", "has_building_violations"]);
  const registered = selected.find(f => f.id === "registered_area_sqm")!;
  assert.match(registered.text, /98.4 מ״ר/);
  assert.match(registered.source, /עמ׳ 6/);
  assert.match(selected.find(f => f.id === "area_difference")!.text, /פער מהותי/);
  assert.match(selected.find(f => f.id === "appraisal_rooms")!.text, /4/);
  assert.equal(selected.find(f => f.id === "rooms_difference")!.kind, "interpretation");
  assert.equal(selected.find(f => f.id === "has_building_violations")!.kind, "fact");
  assert.equal(facts.find(f => f.id === "appraised_value")!.kind, "missing");
  assert.doesNotMatch(JSON.stringify(facts), /DO_NOT_EXPOSE|גרניט פורצלן/);
  assert.match(JSON.stringify(facts), /dana@levi-law\.example/);
  assert.equal(facts.find(f => f.id === "law_firm")?.text.includes("לוי, חדד"), true);
  assert.throws(() => selectEvidence(facts, ["fabricated citation"]));
});

test("auction time uses Israel time, explicitly marks a past date and is distinct from submission deadline", async () => {
  const facts = (await loadEvidence(repo, property.id, Date.UTC(2026, 11, 2)))!;
  const answer = selectEvidence(facts, ["submission_deadline"]);
  assert.equal(answer.find(f => f.id === "submission_deadline")!.kind, "missing");
  assert.match(answer.find(f => f.id === "auction_at")!.text, /11:00.*עבר/);
  assert.equal(answer.find(f => f.id === "availability")!.kind, "missing");
  assert.doesNotMatch(answer.map(f => f.text).join(" "), /פתוח להגשה/);
});

test("a private property cannot trigger appraisal lookup, unrelated rows and read errors fail closed", async () => {
  const archived = {
    getActiveProperty: async () => ({ ...property, is_archived: true }),
    getAppraisalFacts: async () => { throw new Error("must not run"); },
  };
  assert.equal(await loadEvidence(archived, property.id), null);
  await assert.rejects(loadEvidence(repo, "wrong-id"), /scope mismatch/);
  await assert.rejects(loadEvidence({ ...repo, getAppraisalFacts: async () => ({ ...appraisal, property_id: "wrong" }) }, property.id));
  await assert.rejects(loadEvidence({ ...repo, getAppraisalFacts: async () => { throw new Error("read failed"); } }, property.id), /read failed/);
  const missing = (await loadEvidence({ ...repo, getAppraisalFacts: async () => null }, property.id))!;
  assert.equal(missing.find(f => f.id === "has_building_violations")!.kind, "missing");
});

test("user-controlled strings embedded in optional appraisal fields are never passed through", async () => {
  const unsafe = { ...appraisal, extras: [{ group: null, label: "private", value: "private@example.test", page: 2 }] };
  const facts = await loadEvidence({ ...repo, getAppraisalFacts: async () => unsafe }, property.id);
  assert.doesNotMatch(JSON.stringify(facts), /private@example/);
});
