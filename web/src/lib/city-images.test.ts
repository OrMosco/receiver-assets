import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cityAliasKey, cityAliases, cityImage, cityImageCredits, normalizeCityKey } from "./city-images.ts";

describe("normalizeCityKey", () => {
  it("trims and treats hyphens and spaces as the same separator", () => {
    assert.equal(normalizeCityKey("  תל אביב-יפו  "), "תל אביב יפו");
    assert.equal(normalizeCityKey("תל-אביב-יפו"), "תל אביב יפו");
    assert.equal(normalizeCityKey("תל אביב יפו"), "תל אביב יפו");
    assert.equal(normalizeCityKey("תל אביב–יפו"), "תל אביב יפו");
    assert.equal(normalizeCityKey("תל אביב־יפו"), "תל אביב יפו");
    assert.equal(normalizeCityKey("תל  אביב -  יפו"), "תל אביב יפו");
  });
});

describe("cityImage", () => {
  it("resolves the ten credited cities, including hyphen and space variants", () => {
    const telAviv = cityImage("תל אביב-יפו");
    assert.ok(telAviv);
    assert.equal(telAviv.src, "/cities/tel-aviv.jpg");
    assert.equal(telAviv.author, "Eduard Marmet");
    assert.equal(telAviv.license, "CC BY-SA 2.0");
    assert.equal(
      telAviv.sourceUrl,
      "https://commons.wikimedia.org/wiki/File:Skyline_of_Tel_Aviv_(34324506705).jpg",
    );
    assert.equal(cityImage("תל-אביב-יפו")?.src, telAviv.src);
    assert.equal(cityImage(" ירושלים ")?.src, "/cities/jerusalem.jpg");
    assert.equal(cityImage("נס ציונה")?.license, "CC BY-SA 3.0");
    assert.equal(cityImage("ראשון לציון")?.author, "Amos Meron");
    assert.equal(cityImage("אור יהודה")?.src, "/cities/or-yehuda.jpg");
    assert.equal(cityImage("אור יהודה")?.author, "Oyoyoy");
    assert.equal(cityImage("אבן יהודה")?.license, "CC BY 2.5");
    assert.equal(cityImage("עכו")?.author, "Geagea");
    assert.equal(cityImage("הודיה")?.src, "/cities/hodaya.jpg");
    assert.equal(cityImage("ניר צבי")?.src, "/cities/nir-zvi.jpg");
    assert.equal(cityImage("חד נס")?.author, "Biegel");
  });

  it("resolves shorter spellings from the alias list", () => {
    const telAviv = cityImage("תל אביב-יפו");
    const rishon = cityImage("ראשון לציון");
    assert.ok(telAviv);
    assert.ok(rishon);
    assert.equal(cityImage("תל אביב")?.src, telAviv.src);
    assert.equal(cityImage("תל-אביב")?.src, telAviv.src);
    assert.equal(cityImage('ת"א')?.src, telAviv.src);
    assert.equal(cityImage("ת״א")?.src, telAviv.src);
    assert.equal(cityImage("  ת״א  ")?.city, "תל אביב-יפו");
    assert.equal(cityImage("ראשל״צ")?.src, rishon.src);
    assert.equal(cityImage('ראשל"צ')?.src, rishon.src);
    assert.equal(cityImage("ראשל״צ")?.city, "ראשון לציון");
    for (const { alias, city } of cityAliases) {
      assert.equal(cityImage(alias)?.city, city);
      assert.equal(cityAliasKey(alias).includes('"'), false);
    }
  });

  it("leaves cities without a chosen photo on the gradient", () => {
    assert.equal(cityImage("פתח תקווה"), null);
    assert.equal(cityImage("שדרות"), null);
    assert.equal(cityImage("הרצליה"), null);
    assert.equal(cityImage("  "), null);
    assert.equal(cityImage(null), null);
    assert.equal(cityImage(undefined), null);
  });
});

describe("cityImageCredits", () => {
  it("lists each photo with an author, a linked license, and a source page", () => {
    const credits = cityImageCredits();
    assert.equal(credits.length, 10);
    const cities = credits.map((credit) => credit.city);
    assert.deepEqual(cities, [
      "תל אביב-יפו",
      "ירושלים",
      "נס ציונה",
      "ראשון לציון",
      "אור יהודה",
      "אבן יהודה",
      "עכו",
      "הודיה",
      "ניר צבי",
      "חד נס",
    ]);
    for (const credit of credits) {
      assert.match(credit.src, /^\/cities\/[a-z0-9-]+\.jpg$/);
      assert.ok(credit.author.length > 0);
      assert.match(credit.license, /^CC BY/);
      assert.match(credit.licenseUrl, /^https:\/\/creativecommons.org\/licenses\//);
      assert.match(credit.sourceUrl, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
  });
});
