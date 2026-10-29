import Link from "next/link";
import { Suspense } from "react";
import { FeedHomeLink } from "@/components/feed-view";
import { BuildingIcon } from "@/components/icons";
import { MobileMenu, SiteMobileMenu } from "@/components/mobile-menu";
import { SiteNav, SiteNavFallback } from "@/components/site-nav";

const wordmarkClass = "flex min-w-0 items-center gap-2.5";

function Wordmark() {
  return (
    <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-title/15 text-title">
        <BuildingIcon />
      </span>
      <span className="truncate text-type-title text-title">נכסים בכינוס</span>
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 h-16 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-full w-full max-w-350 items-center justify-between gap-3 px-4 sm:px-6">
        {/* RTL: the menu sits at the right edge, before the name. */}
        <div className="flex min-w-0 items-center gap-2">
          <Suspense fallback={<MobileMenu pathname={null} />}>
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
