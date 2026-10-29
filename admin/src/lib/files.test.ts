import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_BYTES, formatBytes, mimeFromFile, storagePathFor, toHex, validateFile } from "./files.ts";

const SHA = "0123456789abcdef".repeat(4);

describe("storagePathFor", () => {
  it("matches the object name pattern from migration 015", () => {
    const path = storagePathFor(SHA, "image/jpeg", new Date("2026-03-05T12:00:00Z"));
    assert.equal(path, `2026/03/${SHA}.jpg`);
    assert.match(path, /^[0-9]{4}\/[0-9]{2}\/[0-9a-f]{64}\.(jpg|png|webp|heic|pdf)$/);
  });

  it("uses UTC for the month", () => {
    assert.equal(
      storagePathFor(SHA, "application/pdf", new Date("2026-10-31T23:30:00-02:00")),
      `2026/11/${SHA}.pdf`,
    );
  });

  it("refuses a bad hash", () => {
    assert.throws(() => storagePathFor("ABC", "image/png", new Date()));
  });
});

describe("validateFile", () => {
  it("accepts the allowed types up to 20MB", () => {
    assert.equal(validateFile({ name: "a.jpg", type: "image/jpeg", size: MAX_BYTES }), null);
    assert.equal(validateFile({ name: "a.pdf", type: "application/pdf", size: 10 }), null);
  });

  it("rejects other types, empty files, and large files", () => {
    assert.ok(validateFile({ name: "a.gif", type: "image/gif", size: 10 }));
    assert.ok(validateFile({ name: "a.jpg", type: "image/jpeg", size: 0 }));
    assert.ok(validateFile({ name: "a.jpg", type: "image/jpeg", size: MAX_BYTES + 1 }));
  });

  it("treats an untyped .heic file as HEIC", () => {
    assert.equal(mimeFromFile("IMG_1.HEIC", ""), "image/heic");
    assert.equal(validateFile({ name: "IMG_1.HEIC", type: "", size: 10 }), null);
  });
});

describe("helpers", () => {
  it("hex-encodes a digest", () => {
    assert.equal(toHex(new Uint8Array([0, 15, 255]).buffer), "000fff");
  });

  it("formats sizes", () => {
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(2048), "2 KB");
    assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
  });
});
