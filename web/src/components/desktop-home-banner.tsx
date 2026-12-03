import Image from "next/image";
import Link from "next/link";
import { ChatIcon } from "@/components/icons";
import banner from "@/assets/desktop-home-banner.webp";

const BANNER_ALT =
  "זוג עומד במרפסת ומשקיף על קו הרקיע. נכסים מכונס נכסים. הזדמנויות אמיתיות. נדל״ן ישראלי במחירים משתלמים.";

/** Desktop home photo. Hidden below `md`, so the phone carousel stays as it is. */
export function DesktopHomeBanner({ chatHref }: { chatHref?: string }) {
  return (
    <section className="relative hidden w-full md:block">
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
      {chatHref && <ChatBannerButton href={chatHref} className="absolute bottom-6 start-8 shadow-lg" />}
    </section>
  );
}

/** "שאלו את הסוכן" button. Rendered only while the site chat is enabled (never on production). */
export function ChatBannerButton({ href, className = "" }: { href: string; className?: string }) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 text-body font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}
    >
      <ChatIcon className="size-5" />
      שאלו את הסוכן על הנכסים
    </Link>
  );
}
