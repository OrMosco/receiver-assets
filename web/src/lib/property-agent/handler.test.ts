import test from "node:test";
import assert from "node:assert/strict";
import { propertyChat } from "@/lib/property-agent/handler";
import { renderEvidenceReply } from "@/lib/property-agent/reply";
import type { EvidenceFact } from "@/lib/property-agent/evidence";

const id = "85eb6ea1-5fac-4354-9412-35990809c876";
const fact: EvidenceFact = {id: "occupancy", kind: "fact", tool: "get_appraisal_facts", text: "מאוכלס", source: "שמאות, עמ׳ 4"};
const services = {
  enabled: true, modelEnabled: false,
  load: async () => [fact],
  authorizeModel: async () => "allowed" as const,
  ask: async () => { throw new Error("unexpected provider call"); },
};
function request(body: object, origin = "https://example.test") {
  return new Request("https://example.test/api/properties/" + id + "/chat", {
    method: "POST", headers: {"Content-Type": "application/json", origin}, body: JSON.stringify(body),
  });
}
const unknown = {question: "אפשר לפרט קצת?"};

test("quick follow-up resolves on the requested property without paid calls", async () => {
  const response = await propertyChat(request({question: "מה המקור?", previousQuestions: ["האם הנכס מאוכלס?"]}), id, services);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body, {propertyId: id, facts: [fact], ...renderEvidenceReply([fact])});
});

test("greetings get a short friendly reply and suggestions without a model call", async () => {
  const paid = {...services, modelEnabled: true, authorizeModel: async () => { throw new Error("no auth"); }, ask: async () => { throw new Error("no model"); }};
  const response = await propertyChat(request({question: "היי"}), id, paid);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.match(body.text, /שלום/);
  assert.equal(body.facts.length, 0);
  assert.ok(body.suggestions?.includes("מה השטח הרשום?"));
});

test("flags prevent reads and paid calls independently", async () => {
  const hidden = await propertyChat(request(unknown), id, {...services, enabled: false, load: async () => { throw Error(); }});
  assert.equal(hidden.status, 404);
  const limited = await propertyChat(request(unknown), id, services);
  assert.equal(limited.status, 200);
  const unclear = await limited.json();
  assert.ok(unclear.text);
  assert.ok(unclear.suggestions?.length);
});

test("unknown listing and failed read have distinct statuses", async () => {
  assert.equal((await propertyChat(request(unknown), id, {...services, load: async () => null})).status, 404);
  const failed = await propertyChat(request(unknown), id, {...services, load: async () => {throw Error("private field");}});
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /private field/);
});

test("rejects client evidence, excessive history, oversized body and foreign origin", async () => {
  for (const body of [{...unknown, propertyId: id}, {...unknown, facts: [fact]}, {...unknown, previousQuestions: Array(4).fill("x")}, {question: "x".repeat(21000)}]) {
    assert.equal((await propertyChat(request(body), id, services)).status, 400);
  }
  assert.equal((await propertyChat(request(unknown, "https://other.test"), id, services)).status, 403);
});

test("paid routing checks identifying content and authorization before provider", async () => {
  const paid = {...services, modelEnabled: true};
  assert.equal((await propertyChat(request({...unknown, previousQuestions: ["פרטים 050-1234567"]}), id, paid)).status, 400);
  for (const [access, status] of [["guest",401],["forbidden",403],["limited",429]] as const) {
    assert.equal((await propertyChat(request(unknown), id, {...paid, authorizeModel: async () => access})).status, status);
  }
  const failed = await propertyChat(request(unknown), id, paid);
  assert.equal(failed.status, 503);
});
