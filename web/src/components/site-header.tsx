import Link from "next/link";
import { Suspense } from "react";
import { FeedHomeLink } from "@/components/feed-view";
import { KonesLogo } from "@/components/kones-logo";
import { MobileMenu, SiteMobileMenu } from "@/components/mobile-menu";
import { SiteNav, SiteNavFallback } from "@/components/site-nav";

const wordmarkClass = "flex min-w-0 shrink items-center";

function Wordmark() {
  return <KonesLogo className="h-9 w-auto shrink-0 sm:h-11" />;
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 pt-safe backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-350 items-center justify-between gap-3 px-4 sm:px-6">
        {/* RTL: the menu is the first item, so it sits on the right, beside the logo. */}
        <div className="flex min-w-0 items-center gap-2">
          <Suspense fallback={<MobileMenu pathname={null} search="" />}>
            <SiteMobileMenu />
          </Suspense>
          <Suspense
            fallback={
              <Link href="/" className={wordmarkClass}>
                <Wordmark />
              </Link>
            }
          >
            <FeedHomeLink className={wordmarkClass}>
              <Wordmark />
            </FeedHomeLink>
          </Suspense>
        </div>
        <Suspense fallback={<SiteNavFallback />}>
          <SiteNav />
        </Suspense>
      </div>
    </header>
  );
}
