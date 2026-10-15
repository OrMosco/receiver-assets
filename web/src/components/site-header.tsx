import Link from "next/link";
import { Suspense } from "react";
import { BuildingIcon } from "@/components/icons";
import { SiteNav, SiteNavFallback } from "@/components/site-nav";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-strong/15 text-brand-strong">
            <BuildingIcon />
          </span>
          <span className="truncate text-base font-bold leading-tight text-brand-strong">נכסים בכינוס</span>
        </Link>
        <Suspense fallback={<SiteNavFallback />}>
          <SiteNav />
        </Suspense>
      </div>
    </header>
  );
}
