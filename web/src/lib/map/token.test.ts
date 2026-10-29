import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

  it("reads the static public env name without crashing when it is unset", () => {
    const previous = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
    delete process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
    assert.equal(mapboxPublicToken(), null);
    process.env.NEXT_PUBLIC_MAPBOX_TOKEN = " pk.live ";
    assert.equal(mapboxPublicToken(), "pk.live");
    if (previous === undefined) delete process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
    else process.env.NEXT_PUBLIC_MAPBOX_TOKEN = previous;
  });

  it("keeps a static Next env reference so the value is inlined", () => {
    const source = readFileSync(new URL("./token.ts", import.meta.url), "utf8");
    assert.match(source, /process\.env\.NEXT_PUBLIC_MAPBOX_TOKEN/);
    assert.equal(source.includes("process.env["), false);
  });
});
