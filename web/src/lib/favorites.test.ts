import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextFavoriteIds, parseFavoriteIds } from "./favorites.ts";

describe("parseFavoriteIds", () => {
  it("keeps unique strings and drops anything else", () => {
    assert.deepEqual(parseFavoriteIds(null), []);
    assert.deepEqual(parseFavoriteIds("nope"), []);
    assert.deepEqual(parseFavoriteIds(JSON.stringify(["a", "a", "", 1, "b"])), ["a", "b"]);
    assert.deepEqual(parseFavoriteIds(JSON.stringify({ id: "a" })), []);
  });
});

describe("nextFavoriteIds", () => {
  it("adds an id and removes it on the next toggle", () => {
    assert.deepEqual(nextFavoriteIds([], "a"), ["a"]);
    assert.deepEqual(nextFavoriteIds(["a", "b"], "a"), ["b"]);
    assert.deepEqual(nextFavoriteIds(["b"], "a"), ["b", "a"]);
  });
});
