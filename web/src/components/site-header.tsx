import Link from "next/link";
import { Suspense } from "react";
import { Mark } from "@/components/mark";
import { SiteNav, SiteNavFallback } from "@/components/site-nav";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur">
      <div className="h-1 bg-pine" />
      <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <Mark />
          <span className="min-w-0">
            <span className="block font-serif text-lg leading-none text-ink">נכסים בכינוס</span>
            <span className="mt-1 block text-xs text-muted">מכרזי כונס נכסים</span>
          </span>
        </Link>
        <Suspense fallback={<SiteNavFallback />}>
          <SiteNav />
        </Suspense>
      </div>
    </header>
  );
}
