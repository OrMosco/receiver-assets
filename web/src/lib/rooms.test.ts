import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { roomsFromName } from "./rooms.ts";

describe("roomsFromName", () => {
  it("reads a half room instead of the digit after the decimal", () => {
    assert.equal(roomsFromName("דירת 3.5 חדרים"), "3.5 חדרים");
  });

  it("normalizes a comma decimal", () => {
    assert.equal(roomsFromName("דירת 3,5 חדרים"), "3.5 חדרים");
  });

  it("reads a whole number", () => {
    assert.equal(roomsFromName("דירת 3 חדרים בפלורנטין"), "3 חדרים");
  });
});
