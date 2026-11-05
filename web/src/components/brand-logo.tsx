/**
 * כונס נדל״ן lockup: the house icon on the left, the Hebrew words on its right.
 * The house is a trace of the logo icon. The wordmark is live Heebo HTML text,
 * not an SVG <text>: WebKit (Safari, and every browser on iOS) skips the bidi
 * algorithm for SVG text that is laid out glyph by glyph, which `textLength`
 * forces, so the words came out mirrored (ן״לדנ סנוכ). HTML text always gets
 * bidi. Proportions match the artwork (height 340, icon 437, gap 53, type 262);
 * see `brand-lockup` in globals.css.
 */
const MARK = "כונס נדל״ן";

const HOUSE =
  "M 52.6 336.2 C 52.3 335.3 50.9 333.0 49.5 331.1 C 46.1 326.5 46.1 320.8 49.4 318.7 C 50.7 317.8 61.0 309.5 72.2 300.3 C 142.3 242.6 137.7 245.7 146.8 250.6 C 149.9 252.2 159.8 258.3 168.8 264.0 C 191.5 278.4 196.5 278.7 208.4 266.2 C 221.6 252.2 245.3 226.6 265.4 204.5 C 287.9 179.8 288.9 178.8 290.1 179.6 C 290.5 179.8 294.8 185.7 299.5 192.5 C 310.3 208.2 313.6 210.1 320.0 204.2 L 323.0 201.5 325.0 177.5 C 326.1 164.3 327.9 144.2 329.0 132.7 C 331.6 105.6 331.6 104.5 328.5 101.5 C 325.0 97.9 323.1 98.1 278.5 106.9 C 256.5 111.2 236.8 115.0 234.8 115.4 C 228.6 116.5 224.8 123.9 228.2 128.2 C 228.9 129.0 235.0 133.4 241.8 138.0 C 248.5 142.6 254.0 146.8 254.0 147.4 C 254.0 148.0 249.6 153.5 244.3 159.5 C 225.6 180.7 192.5 217.5 191.5 218.2 C 189.2 219.9 183.6 218.9 179.1 216.1 C 176.6 214.5 168.0 209.2 160.0 204.1 C 137.7 190.0 137.6 190.0 116.2 208.9 C 50.3 267.0 47.9 269.1 46.9 268.4 C 46.4 268.1 46.0 246.8 46.0 220.9 C 46.0 167.0 47.1 171.8 35.5 177.0 C 24.8 181.8 24.0 181.6 9.7 170.8 C 5.5 167.6 1.6 165.0 1.1 165.0 C 0.4 165.0 0.0 162.3 0.0 158.2 C 0.0 152.6 0.3 151.3 1.9 150.5 C 3.7 149.6 54.5 115.2 77.0 99.6 C 116.5 72.4 218.4 4.3 220.9 3.5 C 222.0 3.2 223.0 2.2 223.0 1.4 C 223.0 0.3 225.1 0.0 234.0 0.0 C 242.5 0.0 245.0 0.3 245.0 1.3 C 245.0 2.1 246.1 3.2 247.3 3.7 C 248.6 4.3 254.6 8.4 260.6 12.7 C 316.5 53.4 330.2 63.0 332.5 63.0 L 335.0 63.0 335.0 43.4 C 335.0 14.5 333.3 16.0 365.5 16.0 C 391.4 16.0 392.1 16.2 394.9 21.7 C 395.7 23.2 396.0 37.1 396.0 66.7 L 396.0 109.5 414.7 123.5 C 424.9 131.2 434.2 137.9 435.2 138.5 C 436.7 139.3 437.0 140.8 437.0 148.7 C 437.0 154.9 436.6 158.0 435.9 158.0 C 435.3 158.0 432.3 160.3 429.3 163.0 C 419.3 172.1 412.5 174.3 402.1 171.6 C 398.7 170.7 395.2 170.0 394.4 170.0 C 393.2 170.0 393.0 181.5 393.0 249.1 C 393.0 327.6 393.0 328.3 390.9 331.6 C 389.8 333.5 388.4 335.0 387.9 335.0 C 387.4 335.0 387.0 335.7 387.0 336.5 C 387.0 339.0 53.5 338.8 52.6 336.2 Z";

/**
 * `className` sets the lockup height with `logo-h-9` / `logo-h-11` (and their
 * breakpoint variants); the icon, gap and type scale from it.
 */
export function BrandLogo({ className = "logo-h-9 sm:logo-h-11" }: { className?: string }) {
  return (
    <span dir="ltr" role="img" aria-label={MARK} className={`brand-lockup inline-flex shrink-0 items-center ${className}`}>
      <svg viewBox="0 0 437 340" width={437} height={340} aria-hidden className="h-full w-auto shrink-0">
        <path className="fill-primary" fillRule="evenodd" d={HOUSE} />
      </svg>
      <span
        dir="rtl"
        lang="he"
        aria-hidden
        className="whitespace-nowrap font-black leading-none tracking-tight text-title"
      >
        {MARK}
      </span>
    </span>
  );
}
