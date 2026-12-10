import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizePropertyAgentModel,
  consumeModelDailyCap,
  modelDailyCap,
  propertyAgentClientKey,
} from "@/lib/property-agent/access";

function request(headers: Record<string, string> = {}) {
  return new Request("https://example.test/api/properties/x/chat", {method: "POST", headers});
}

test("client key uses the first forwarded address and falls back to unknown", () => {
  assert.equal(propertyAgentClientKey(request({"x-forwarded-for": " 1.1.1.1, 2.2.2.2"})), "1.1.1.1");
  assert.equal(propertyAgentClientKey(request({"x-real-ip": "3.3.3.3"})), "3.3.3.3");
  assert.equal(propertyAgentClientKey(request()), "unknown");
});

test("daily cap is per key and resets on a new UTC day", () => {
  const store = new Map<string, {day: string; count: number}>();
  const day = new Date("2026-12-03T10:00:00Z");
  for (let i = 0; i < modelDailyCap; i++) assert.equal(consumeModelDailyCap("ip:1.1.1.1", store, day), "allowed");
  assert.equal(consumeModelDailyCap("ip:1.1.1.1", store, day), "limited");
  assert.equal(consumeModelDailyCap("ip:9.9.9.9", store, day), "allowed");
  assert.equal(consumeModelDailyCap("ip:1.1.1.1", store, new Date("2026-12-04T00:00:00Z")), "allowed");
});

test("anonymous preview path skips session and tester ids and caps by IP", async () => {
  const store = new Map<string, {day: string; count: number}>();
  const getUser = async () => { throw new Error("session should not be read"); };
  const first = await authorizePropertyAgentModel(
    request({"x-forwarded-for": "8.8.8.8"}),
    {anonymousAllowed: true, testerIds: "", getUser, store},
  );
  assert.equal(first, "allowed");
  for (let i = 1; i < modelDailyCap; i++) {
    assert.equal(await authorizePropertyAgentModel(request({"x-forwarded-for": "8.8.8.8"}), {anonymousAllowed: true, getUser, store}), "allowed");
  }
  assert.equal(await authorizePropertyAgentModel(request({"x-forwarded-for": "8.8.8.8"}), {anonymousAllowed: true, getUser, store}), "limited");
  assert.equal(await authorizePropertyAgentModel(request({"x-forwarded-for": "9.9.9.9"}), {anonymousAllowed: true, getUser, store}), "allowed");
});

test("signed-in tester path is unchanged when anonymous preview is off", async () => {
  const store = new Map<string, {day: string; count: number}>();
  assert.equal(await authorizePropertyAgentModel(request(), {anonymousAllowed: false, testerIds: undefined}), "forbidden");
  assert.equal(await authorizePropertyAgentModel(request(), {
    anonymousAllowed: false, testerIds: "user-1", store,
    getUser: async () => ({user: null, error: {name: "AuthSessionMissingError", status: 401}}),
  }), "guest");
  assert.equal(await authorizePropertyAgentModel(request(), {
    anonymousAllowed: false, testerIds: "user-1", store,
    getUser: async () => ({user: {id: "user-2"}, error: null}),
  }), "forbidden");
  assert.equal(await authorizePropertyAgentModel(request(), {
    anonymousAllowed: false, testerIds: "user-1", store,
    getUser: async () => ({user: {id: "user-1"}, error: null}),
  }), "allowed");
});
