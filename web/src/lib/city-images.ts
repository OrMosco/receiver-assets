/**
 * Default city photos for card media. A property `image_url` still wins;
 * this map is only the fallback, and it is not a database column.
 *
 * Names are the exact `properties_with_days_left.city` strings. Lookup
 * trims and treats hyphens (including Hebrew maqaf) and spaces as the same.
 * `cityAliases` adds shorter spellings such as ת"א and ראשל״צ.
 */

export type CityImage = {
  src: string;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
};

const bySa40 = "https://creativecommons.org/licenses/by-sa/4.0/";
const bySa30 = "https://creativecommons.org/licenses/by-sa/3.0/";
const bySa20 = "https://creativecommons.org/licenses/by-sa/2.0/";
const by40 = "https://creativecommons.org/licenses/by/4.0/";
const by25 = "https://creativecommons.org/licenses/by/2.5/";

export const cityImages = {
  "תל אביב-יפו": {
    src: "/cities/tel-aviv.jpg",
    author: "Eduard Marmet",
    license: "CC BY-SA 2.0",
    licenseUrl: bySa20,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Skyline_of_Tel_Aviv_(34324506705).jpg",
  },
  "ירושלים": {
    src: "/cities/jerusalem.jpg",
    author: "Godot13",
    license: "CC BY-SA 4.0",
    licenseUrl: bySa40,
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Jerusalem-2013(2)-Aerial-Temple_Mount-(south_exposure).jpg",
  },
  "נס ציונה": {
    src: "/cities/ness-ziona.jpg",
    author: "Amos Meron",
    license: "CC BY-SA 3.0",
    licenseUrl: bySa30,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Ness_Ziona_Aerial_View.jpg",
  },
  "ראשון לציון": {
    src: "/cities/rishon-lezion.jpg",
    author: "Amos Meron",
    license: "CC BY-SA 3.0",
    licenseUrl: bySa30,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Rishon_LeZion_West_Aerial_View.jpg",
  },
  "אור יהודה": {
    src: "/cities/or-yehuda.jpg",
    author: "Oyoyoy",
    license: "CC BY-SA 4.0",
    licenseUrl: bySa40,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Or_Yehuda_2010.jpg",
  },
  "אבן יהודה": {
    src: "/cities/even-yehuda.jpg",
    author: "דוידי ורדי",
    license: "CC BY 2.5",
    licenseUrl: by25,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:94936_even_yehuda_and_netanya_PikiWiki_Israel.jpg",
  },
  "עכו": {
    src: "/cities/acre.jpg",
    author: "Geagea",
    license: "CC BY 4.0",
    licenseUrl: by40,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Old_City_of_Acre._panorama_(11_April,_2015).jpg",
  },
  "הודיה": {
    src: "/cities/hodaya.jpg",
    author: "Amos Meron",
    license: "CC BY-SA 3.0",
    licenseUrl: bySa30,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Hodaya_Aerial_View.jpg",
  },
  "ניר צבי": {
    src: "/cities/nir-zvi.jpg",
    author: "Hagai Agmon-Snir حچاي اچمون-سنير חגי אגמון-שניר",
    license: "CC BY-SA 4.0",
    licenseUrl: bySa40,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:NirZeviJune132022.jpg",
  },
  "חד נס": {
    src: "/cities/had-nes.jpg",
    author: "Biegel",
    license: "CC BY-SA 4.0",
    licenseUrl: bySa40,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Had_nes_2.jpg",
  },
} as const satisfies Record<string, CityImage>;

export type CreditedCity = keyof typeof cityImages;

export type CityImageCredit = CityImage & { city: CreditedCity };

/** Trim, fold hyphens into spaces, and collapse whitespace so DB spellings still match. */
export function normalizeCityKey(city: string): string {
  return city
    .normalize("NFC")
    .trim()
    .replace(/[\u05be\u2010\u2011\u2012\u2013\u2014\u2015\u2212-]/g, " ")
    .replace(/\s+/g, " ");
}

/** Shorter spellings that should use the same city photo. */
export const cityAliases = [
  { alias: "תל אביב", city: "תל אביב-יפו" },
  { alias: 'ת"א', city: "תל אביב-יפו" },
  { alias: "ת״א", city: "תל אביב-יפו" },
  { alias: "ראשל״צ", city: "ראשון לציון" },
  { alias: 'ראשל"צ', city: "ראשון לציון" },
] as const satisfies readonly { alias: string; city: CreditedCity }[];

const byKey = new Map<string, CityImageCredit>(
  (Object.entries(cityImages) as [CreditedCity, CityImage][]).map(([city, image]) => [
    normalizeCityKey(city),
    { city, ...image },
  ]),
);

/** Same as `normalizeCityKey`, plus straight, curly, and Hebrew quotation marks removed. */
export function cityAliasKey(city: string): string {
  return normalizeCityKey(city).replace(/[\u0022\u0027\u05f3\u05f4\u2018\u2019\u201c\u201d]/g, "");
}

const aliasByKey = new Map<string, CreditedCity>(
  cityAliases.map(({ alias, city }) => [cityAliasKey(alias), city]),
);

export function cityImage(city: string | null | undefined): CityImageCredit | null {
  if (!city) return null;
  const direct = byKey.get(normalizeCityKey(city));
  if (direct) return direct;
  const canonical = aliasByKey.get(cityAliasKey(city));
  if (!canonical) return null;
  return byKey.get(normalizeCityKey(canonical)) ?? null;
}

export function cityImageCredits(): CityImageCredit[] {
  return (Object.keys(cityImages) as CreditedCity[]).flatMap((city) => {
    const credit = byKey.get(normalizeCityKey(city));
    return credit ? [credit] : [];
  });
}
