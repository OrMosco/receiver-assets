import Image from "next/image";
import banner from "@/assets/desktop-home-banner.webp";

const BANNER_ALT =
  "זוג עומד במרפסת ומשקיף על קו הרקיע. נכסים מכונס נכסים. הזדמנויות אמיתיות. נדל״ן ישראלי במחירים משתלמים.";

/** Desktop home photo. Hidden below `md`, so the phone carousel stays as it is. */
export function DesktopHomeBanner() {
  return (
    <section className="hidden w-full md:block">
      <Image
        src={banner}
        alt={BANNER_ALT}
        width={banner.width}
        height={banner.height}
        sizes="(min-width: 48rem) 100vw, 1px"
        quality={85}
        priority
        className="block aspect-banner h-auto w-full"
      />
    </section>
  );
}
