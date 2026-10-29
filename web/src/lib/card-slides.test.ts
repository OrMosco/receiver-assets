import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardSlides } from "./card-slides.ts";

describe("cardSlides", () => {
  it("keeps every property photo, including a gallery", () => {
    const slides = cardSlides({
      title: "דירה",
      imageUrls: ["https://example.com/a.jpg", "  ", "https://example.com/b.jpg"],
      illustrative: false,
      citySrc: "/cities/tel-aviv.jpg",
      cityLabel: "תל אביב-יפו",
    });
    assert.deepEqual(
      slides.map((slide) => slide.kind),
      ["photo", "photo"],
    );
    assert.equal(slides[0]?.kind === "photo" ? slides[0].src : "", "https://example.com/a.jpg");
    assert.equal(slides[1]?.kind === "photo" ? slides[1].src : "", "https://example.com/b.jpg");
  });

  it("falls back to one city photo, then a placeholder", () => {
    const city = cardSlides({
      title: "דירה",
      imageUrls: [],
      illustrative: false,
      citySrc: "/cities/tel-aviv.jpg",
      cityLabel: "תל אביב-יפו",
    });
    assert.equal(city.length, 1);
    assert.equal(city[0]?.kind, "city");
    const empty = cardSlides({
      title: "מחסן",
      imageUrls: [],
      illustrative: false,
      citySrc: null,
      cityLabel: null,
    });
    assert.equal(empty[0]?.kind, "placeholder");
  });
});
