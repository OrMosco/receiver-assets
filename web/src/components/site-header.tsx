import Link from "next/link";
import { Suspense } from "react";
import { FeedHomeLink } from "@/components/feed-view";
import { KonesLogo } from "@/components/kones-logo";
import { SiteNav, SiteNavFallback } from "@/components/site-nav";

const wordmarkClass = "flex min-w-0 shrink items-center";

function Wordmark() {
  return <KonesLogo className="h-9 w-auto shrink-0 sm:h-11" />;
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 pt-safe backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-350 items-center justify-between gap-3 px-4 sm:px-6">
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
        <Suspense fallback={<SiteNavFallback />}>
          <SiteNav />
        </Suspense>
      </div>
    </header>
  );
}
