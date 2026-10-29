type HomeBannerSlide = {
  id: string;
  title: string;
  subline: string;
};

export const homeBannerCopy = {
  title: "נכסים מכונסי נכסים במקום אחד",
  subline: "דירות, בתים, מגרשים ונכסים מסחריים. חיפוש לפי עיר, כתובת או גוש וחלקה.",
};

/**
 * One frame for now. Another entry is another slide; the band stays static
 * until there is more than one, so there is no autoplay and no empty control.
 */
const slides: HomeBannerSlide[] = [
  {
    id: "feed",
    title: homeBannerCopy.title,
    subline: homeBannerCopy.subline,
  },
];

/** Desktop home band. Hidden below `md`, so the phone hero stays as it is. */
export function DesktopHomeBanner() {
  const slide = slides[0];
  if (!slide) return null;

  return (
    <section className="hidden bg-gradient-to-l from-title to-primary text-primary-foreground md:block" aria-label={slide.title}>
      <div className="mx-auto flex h-banner w-full max-w-350 items-center gap-6 px-4 sm:px-6">
        <div className="min-w-0 flex-1">
          <h1 className="max-w-3xl text-display text-balance text-primary-foreground">{slide.title}</h1>
          <p className="mt-3 max-w-2xl text-body-lg text-primary-foreground">{slide.subline}</p>
        </div>
        <BannerArt />
      </div>
    </section>
  );
}

/** Same stroke drawings as the property placeholder, in white, as a quiet side panel. */
function BannerArt() {
  return (
    <div className="hidden w-64 shrink-0 lg:block" aria-hidden>
      <svg viewBox="0 0 360 140" className="h-auto w-full text-primary-foreground" fill="none">
        <g transform="translate(0 20) scale(0.82)">
          <path d="M28 56 80 22l52 34" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M40 52v48h80V52" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
          <rect x="70" y="72" width="20" height="28" rx="1" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="2" />
          <rect x="48" y="64" width="14" height="12" rx="1" stroke="currentColor" strokeWidth="2" />
          <rect x="98" y="64" width="14" height="12" rx="1" stroke="currentColor" strokeWidth="2" />
        </g>
        <g transform="translate(128 10)">
          <rect x="38" y="18" width="84" height="86" rx="4" stroke="currentColor" strokeWidth="2.5" />
          <path d="M38 40h84M38 62h84M38 84h84M66 18v86M94 18v86" stroke="currentColor" strokeWidth="2" />
          <rect x="72" y="88" width="16" height="16" rx="1" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="2" />
        </g>
        <g transform="translate(236 28) scale(0.68)">
          <rect x="22" y="36" width="116" height="64" rx="3" stroke="currentColor" strokeWidth="2.5" />
          <path d="M22 56h116" stroke="currentColor" strokeWidth="2" />
          <path d="M34 36c8 14 20 14 28 0M70 36c8 14 20 14 28 0M98 36c6 14 16 14 24 0" stroke="currentColor" strokeWidth="2" />
          <rect x="68" y="68" width="24" height="32" rx="1" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="2" />
          <rect x="36" y="66" width="18" height="14" rx="1" stroke="currentColor" strokeWidth="2" />
          <rect x="106" y="66" width="18" height="14" rx="1" stroke="currentColor" strokeWidth="2" />
        </g>
      </svg>
    </div>
  );
}
