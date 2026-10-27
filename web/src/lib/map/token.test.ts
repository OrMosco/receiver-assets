import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mapboxPublicToken, mapboxTokenFrom } from "./token.ts";

describe("mapbox token", () => {
  it("treats a blank token as missing", () => {
    assert.equal(mapboxTokenFrom(undefined), null);
    assert.equal(mapboxTokenFrom(null), null);
    assert.equal(mapboxTokenFrom(""), null);
    assert.equal(mapboxTokenFrom("   "), null);
    assert.equal(mapboxTokenFrom(" pk.test "), "pk.test");
  });

  it("reads the public env name without crashing when it is unset", () => {
    const name = ["NEXT", "PUBLIC", "MAPBOX", "TOKEN"].join("_");
    const previous = process.env[name];
    delete process.env[name];
    assert.equal(mapboxPublicToken(), null);
    process.env[name] = " pk.live ";
    assert.equal(mapboxPublicToken(), "pk.live");
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  });
});
