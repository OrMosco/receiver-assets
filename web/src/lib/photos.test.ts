import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  arrowKeyDelta,
  galleryTileClass,
  morePhotosLabel,
  countByProperty,
  photoAlt,
  photoCounter,
  photoFit,
  photoLabel,
  publicPhotoUrl,
  sortPhotos,
  stepIndex,
  swipeDelta,
} from "./photos.ts";

function photo(
  id: string,
  isCover: boolean,
  sortOrder: number | null,
  publishedAt = "2026-10-01T10:00:00Z",
) {
  return { id, is_cover: isCover, sort_order: sortOrder, published_at: publishedAt };
}

describe("sortPhotos", () => {
  it("puts the cover first, then sort_order with nulls last", () => {
    const sorted = sortPhotos([
      photo("a", false, null),
      photo("b", false, 2),
      photo("c", true, 9),
      photo("d", false, 1),
    ]);
    assert.deepEqual(sorted.map((row) => row.id), ["c", "d", "b", "a"]);
  });

  it("breaks ties by published_at, then id, so the order is stable", () => {
    const rows = [
      photo("z", false, null, "2026-10-02T00:00:00Z"),
      photo("y", false, null, "2026-10-01T00:00:00Z"),
      photo("b", false, 3, "2026-10-01T00:00:00Z"),
      photo("a", false, 3, "2026-10-01T00:00:00Z"),
    ];
    const once = sortPhotos(rows).map((row) => row.id);
    const reversed = sortPhotos([...rows].reverse()).map((row) => row.id);
    assert.deepEqual(once, ["a", "b", "y", "z"]);
    assert.deepEqual(reversed, once);
  });

  it("does not mutate its input", () => {
    const rows = [photo("b", false, 2), photo("a", true, null)];
    sortPhotos(rows);
    assert.deepEqual(rows.map((row) => row.id), ["b", "a"]);
  });
});

describe("publicPhotoUrl", () => {
  it("builds the public bucket URL", () => {
    assert.equal(
      publicPhotoUrl("https://abc.supabase.co", "properties/p1/ab12.jpg"),
      "https://abc.supabase.co/storage/v1/object/public/property-images/properties/p1/ab12.jpg",
    );
  });

  it("drops a trailing slash and encodes segments", () => {
    assert.equal(
      publicPhotoUrl("https://abc.supabase.co/", "/properties/p 1/a#b.jpg"),
      "https://abc.supabase.co/storage/v1/object/public/property-images/properties/p%201/a%23b.jpg",
    );
  });
});

describe("photo labels", () => {
  it("prefers the subject over the classification", () => {
    assert.equal(photoLabel({ subject: "סלון", classification: "interior" }), "סלון");
    assert.equal(photoLabel({ subject: "  ", classification: "facade" }), "חזית הבניין");
    assert.equal(photoLabel({ subject: null, classification: "plan" }), "תוכנית הנכס");
  });

  it("builds Hebrew alt text with the position", () => {
    assert.equal(
      photoAlt({ subject: "סלון", classification: "interior" }, "דירת 4 חדרים ברחוב הרצל", 1, 12),
      "סלון — דירת 4 חדרים ברחוב הרצל, תמונה 2 מתוך 12",
    );
  });

  it("leaves the position out when there is one photo", () => {
    assert.equal(
      photoAlt({ subject: null, classification: "facade" }, "בית פרטי", 0, 1),
      "חזית הבניין — בית פרטי",
    );
  });

  it("formats the counter", () => {
    assert.equal(photoCounter(2, 12), "3 / 12");
  });
});

describe("stepIndex", () => {
  it("clamps by default", () => {
    assert.equal(stepIndex(0, 5, -1), 0);
    assert.equal(stepIndex(4, 5, 1), 4);
    assert.equal(stepIndex(2, 5, 1), 3);
  });

  it("wraps when asked", () => {
    assert.equal(stepIndex(0, 5, -1, true), 4);
    assert.equal(stepIndex(4, 5, 1, true), 0);
  });

  it("returns 0 for an empty gallery", () => {
    assert.equal(stepIndex(3, 0, 1), 0);
    assert.equal(stepIndex(3, 0, 1, true), 0);
  });
});

describe("arrowKeyDelta", () => {
  it("in RTL, ArrowLeft is next and ArrowRight is previous", () => {
    assert.equal(arrowKeyDelta("ArrowLeft", "rtl"), 1);
    assert.equal(arrowKeyDelta("ArrowRight", "rtl"), -1);
  });

  it("mirrors in LTR", () => {
    assert.equal(arrowKeyDelta("ArrowLeft", "ltr"), -1);
    assert.equal(arrowKeyDelta("ArrowRight", "ltr"), 1);
  });

  it("ignores other keys", () => {
    assert.equal(arrowKeyDelta("ArrowUp", "rtl"), 0);
    assert.equal(arrowKeyDelta("Enter", "rtl"), 0);
  });
});

describe("swipeDelta", () => {
  it("in RTL, a drag to the right is next", () => {
    assert.equal(swipeDelta(80, "rtl"), 1);
    assert.equal(swipeDelta(-80, "rtl"), -1);
  });

  it("mirrors in LTR", () => {
    assert.equal(swipeDelta(80, "ltr"), -1);
    assert.equal(swipeDelta(-80, "ltr"), 1);
  });

  it("ignores short movements", () => {
    assert.equal(swipeDelta(10, "rtl"), 0);
  });
});

describe("countByProperty", () => {
  it("counts rows per property", () => {
    assert.deepEqual(
      countByProperty([{ property_id: "a" }, { property_id: "b" }, { property_id: "a" }]),
      { a: 2, b: 1 },
    );
    assert.deepEqual(countByProperty([]), {});
  });
});

describe("photoFit", () => {
  it("shows plans and maps whole", () => {
    assert.equal(photoFit({ classification: "plan" }), "contain");
    assert.equal(photoFit({ classification: "map" }), "contain");
    assert.equal(photoFit({ classification: "interior" }), "cover");
  });
});

describe("desktop gallery tiles", () => {
  it("fills the 2×2 block beside the large photo without holes", () => {
    assert.deepEqual([0, 1, 2, 3].map((i) => galleryTileClass(4, i)), ["", "", "", ""]);
    assert.deepEqual([0, 1, 2].map((i) => galleryTileClass(3, i)), ["", "", "col-span-2"]);
    assert.deepEqual([0, 1].map((i) => galleryTileClass(2, i)), ["col-span-2", "col-span-2"]);
    assert.equal(galleryTileClass(1, 0), "col-span-2 row-span-2");
  });

  it("offers all photos only when there are more than the five tiles", () => {
    assert.equal(morePhotosLabel(5), null);
    assert.equal(morePhotosLabel(8), "כל 8 התמונות");
  });
});
