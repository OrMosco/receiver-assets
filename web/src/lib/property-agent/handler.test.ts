import test from "node:test";
import assert from "node:assert/strict";
import { propertyChat } from "@/lib/property-agent/handler";
import { renderEvidenceReply, unclearReply } from "@/lib/property-agent/reply";
import { chunkStream, readChat, textChunks } from "@/lib/property-agent/test-stream";
import type { EvidenceFact } from "@/lib/property-agent/evidence";

const id = "85eb6ea1-5fac-4354-9412-35990809c876";
const fact: EvidenceFact = {id: "occupancy", kind: "fact", tool: "get_appraisal_facts", text: "מאוכלס", source: "שמאות, עמ׳ 4"};
const services = {
  enabled: true, modelEnabled: false,
  load: async () => [fact],
  authorizeModel: async () => "allowed" as const,
  ask: async () => { throw new Error("unexpected provider call"); },
  write: () => { throw new Error("unexpected writer call"); },
};
function request(body: object, origin = "https://example.test") {
  return new Request("https://example.test/api/properties/" + id + "/chat", {
    method: "POST", headers: {"Content-Type": "application/json", origin}, body: JSON.stringify(body),
  });
}
const unknown = {question: "אפשר לפרט קצת?"};

const ask = (question: string, ...earlier: Array<["user" | "assistant", string]>) =>
  request({messages: [...earlier.map(([role, text]) => ({role, text})), {role: "user", text: question}]});

test("quick follow-up resolves on the requested property without paid calls", async () => {
  const response = await propertyChat(ask("מה המקור?", ["user", "האם הנכס מאוכלס?"], ["assistant", "הנכס מאוכלס. [E1]"]), id, services);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-vercel-ai-ui-message-stream"), "v1");
  const body = await readChat(response);
  assert.deepEqual(body.data.evidence.refs.map((ref: {id: string; ref: string; chip: string}) => [ref.ref, ref.id, ref.chip]), [["E1", "occupancy", "שמאות · עמ׳ 4"]]);
  assert.equal(body.text, renderEvidenceReply([fact]).text);
  assert.match(body.text, /\[E1\]/);
});

test("greetings get a short friendly reply and suggestions without a model call", async () => {
  const paid = {...services, modelEnabled: true, authorizeModel: async () => { throw new Error("no auth"); }, ask: async () => { throw new Error("no model"); }};
  const response = await propertyChat(ask("היי"), id, paid);
  assert.equal(response.status, 200);
  const body = await readChat(response);
  assert.match(body.text, /שלום/);
  assert.equal(body.data.evidence, undefined);
  assert.equal(body.data.suggestions, undefined);
  assert.deepEqual(body.types.filter(type => type === "start" || type === "finish"), ["start", "finish"]);
});

test("flags prevent reads and paid calls independently", async () => {
  const hidden = await propertyChat(ask(unknown.question), id, {...services, enabled: false, load: async () => { throw Error(); }});
  assert.equal(hidden.status, 404);
  const limited = await propertyChat(ask(unknown.question), id, services);
  assert.equal(limited.status, 200);
  assert.equal((await readChat(limited)).text, unclearReply.text);
});

test("unknown listing and failed read have distinct statuses", async () => {
  assert.equal((await propertyChat(ask(unknown.question), id, {...services, load: async () => null})).status, 404);
  const failed = await propertyChat(ask(unknown.question), id, {...services, load: async () => {throw Error("private field");}});
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /private field/);
});

test("rejects client evidence, excessive history, oversized body and foreign origin", async () => {
  const messages = [{role: "user", text: unknown.question}];
  const many = Array.from({length: 21}, () => ({role: "user", text: "x"}));
  const bodies = [
    {messages, propertyId: id}, {messages, facts: [fact]}, {question: unknown.question}, {messages: many},
    {messages: [{role: "user", text: "x".repeat(1501)}]}, {messages: [{role: "user", text: "x".repeat(1001)}]},
    {messages: [{role: "user", text: "שאלה"}, {role: "assistant", text: "תשובה"}]},
    {messages: [{role: "system", text: "x"}]}, {messages: [{role: "user", text: "x".repeat(21000)}]},
  ];
  for (const body of bodies) assert.equal((await propertyChat(request(body), id, services)).status, 400);
  assert.equal((await propertyChat(request({messages}, "https://other.test"), id, services)).status, 403);
  const history = Array.from({length: 19}, (_, index) => ({role: index % 2 ? "assistant" : "user", text: "x".repeat(1500)}));
  assert.equal((await propertyChat(request({messages: [...history, {role: "user", text: unknown.question}]}), id, services)).status, 200);
});

test("paid routing checks identifying content and authorization before provider", async () => {
  const paid = {...services, modelEnabled: true};
  const sensitive = request({messages: [{role: "user", text: "פרטים 050-1234567"}, {role: "assistant", text: "?"}, {role: "user", text: unknown.question}]});
  assert.equal((await propertyChat(sensitive, id, paid)).status, 400);
  for (const [access, status] of [["guest",401],["forbidden",403],["limited",429]] as const) {
    assert.equal((await propertyChat(ask(unknown.question), id, {...paid, authorizeModel: async () => access})).status, status);
  }
  const failed = await propertyChat(ask(unknown.question), id, paid);
  assert.equal(failed.status, 503);
});

const occupancy: EvidenceFact = {id: "occupancy", kind: "fact", tool: "get_appraisal_facts", text: "תפוסה במועד השומה — לא מאוכלס", source: "שמאות, עמ׳ 2"};
const violations: EvidenceFact = {id: "has_building_violations", kind: "fact", tool: "get_appraisal_facts", text: "חריגות בנייה במועד השומה — צוין שאין חריגות", source: "שמאות, עמ׳ 12"};
const modelServices = (written: Array<ReturnType<typeof textChunks>>, picked = [violations]) => {
  const calls: {history: unknown; ids: string[]; writes: number} = {history: null, ids: [], writes: 0};
  return {calls, services: {
    ...services, modelEnabled: true,
    load: async () => [fact, occupancy, violations],
    ask: async (_q: string, history: unknown, ids: string[]) => { calls.history = history; calls.ids = ids; return picked; },
    write: () => chunkStream(written[calls.writes++]!),
  }};
};
const followUp = () => request({
  messages: [{role: "user", text: "מה מצב הנכס?"}, {role: "assistant", text: "הנכס לא מאוכלס."}, {role: "user", text: "והאם יש חריגות בנייה?"}],
  factIds: ["occupancy"],
});

test("follow-up reaches the planner with history and prior fact ids, and the writer streams cited prose", async () => {
  const {calls, services: paid} = modelServices([textChunks("לא, ", "צוין שאין חריגות בנייה. [E1]")]);
  const response = await propertyChat(followUp(), id, paid);
  assert.equal(response.status, 200);
  assert.deepEqual(calls.history, [{role: "user", text: "מה מצב הנכס?"}, {role: "assistant", text: "הנכס לא מאוכלס."}]);
  assert.deepEqual(calls.ids, ["occupancy"]);
  const body = await readChat(response);
  assert.equal(body.text, "לא, צוין שאין חריגות בנייה. [E1]");
  assert.equal(body.data.replace, undefined);
  assert.equal(body.data.evidence.refs[0].chip, "שמאות · עמ׳ 12");
  assert.equal(body.types.at(-1), "finish");
});

test("writer prose with unknown markers or ungrounded numbers is replaced by deterministic text", async () => {
  for (const bad of ["אין חריגות. [E4]", "אין חריגות, נבדק ב-2025. [E1]", "אין חריגות בנייה.", "אין חריגות [בערך]. [E1]"]) {
    const {services: paid} = modelServices([textChunks(bad)]);
    const body = await readChat(await propertyChat(followUp(), id, paid));
    assert.equal(body.streamed, bad);
    assert.equal(body.data.replace.text, renderEvidenceReply([violations]).text);
    assert.equal(body.text, "במועד השומה צוין שאין חריגות בנייה. [E1]");
  }
});

test("a failed writer stream falls back to deterministic text", async () => {
  const {services: paid} = modelServices([[{type: "text-start", id: "t"}, {type: "text-delta", id: "t", delta: "אין חריגות. [E1]"}, {type: "error", errorText: "boom"}]]);
  const body = await readChat(await propertyChat(followUp(), id, paid));
  assert.equal(body.text, "במועד השומה צוין שאין חריגות בנייה. [E1]");
  assert.ok(!body.types.includes("error"));
});

test("an unsupported selection returns the clarify text without calling the writer", async () => {
  const {services: paid} = modelServices([], []);
  const body = await readChat(await propertyChat(followUp(), id, paid));
  assert.equal(body.text, unclearReply.text);
});
