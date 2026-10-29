export type CardSlide =
  | { kind: "photo"; key: string; src: string; alt: string; illustrative: boolean }
  | { kind: "city"; key: string; src: string; alt: string }
  | { kind: "placeholder"; key: string; alt: string };

/** Property photos win. A city photo is the single fallback. Otherwise a placeholder. */
export function cardSlides(input: {
  title: string;
  imageUrls: readonly string[];
  illustrative: boolean;
  citySrc: string | null;
  cityLabel: string | null;
}): CardSlide[] {
  const urls = input.imageUrls.map((url) => url.trim()).filter(Boolean);
  if (urls.length > 0) {
    const alt = input.illustrative ? `${input.title}. תמונה להמחשה של האזור` : input.title;
    return urls.map((src, index) => ({
      kind: "photo",
      key: `${index}:${src}`,
      src,
      alt,
      illustrative: input.illustrative,
    }));
  }
  if (input.citySrc && input.cityLabel) {
    return [
      {
        kind: "city",
        key: input.citySrc,
        src: input.citySrc,
        alt: `תמונה להמחשה: ${input.cityLabel}`,
      },
    ];
  }
  return [{ kind: "placeholder", key: "placeholder", alt: input.title }];
}
