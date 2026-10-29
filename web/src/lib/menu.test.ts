import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { menuCurrent } from "./menu.ts";

describe("menuCurrent", () => {
  it("marks nothing when the path is still unknown", () => {
    assert.deepEqual(menuCurrent(null, ""), {
      favorites: false,
      alerts: false,
      assets: false,
    });
  });

  it("marks the assets row on the feed and on a property", () => {
    assert.equal(menuCurrent("/", "").assets, true);
    assert.equal(menuCurrent("/properties/1", "").assets, true);
    assert.equal(menuCurrent("/", "").favorites, false);
  });

  it("lets favorites win over assets when saved=1", () => {
    const current = menuCurrent("/", "saved=1");
    assert.equal(current.favorites, true);
    assert.equal(current.assets, false);
    assert.equal(menuCurrent("/", "?saved=1").favorites, true);
  });

  it("marks alerts only under /alerts", () => {
    assert.equal(menuCurrent("/alerts", "").alerts, true);
    assert.equal(menuCurrent("/alerts/new", "").alerts, true);
    assert.equal(menuCurrent("/mock/map", "").alerts, false);
    assert.equal(menuCurrent("/mock/map", "").assets, false);
  });
});
