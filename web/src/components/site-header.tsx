import Link from "next/link";
import { Suspense } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { DesktopSidebarToggle } from "@/components/desktop-sidebar";
import { FeedHomeLink } from "@/components/feed-view";
import { HeaderAuthButtons } from "@/components/header-auth-buttons";
import { MobileMenu, SiteMobileMenu } from "@/components/mobile-menu";
import { SiteNav, SiteNavFallback } from "@/components/site-nav";

const logoLinkClass =
  "pointer-events-auto inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Wordmark() {
  return <BrandLogo />;
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 pt-safe backdrop-blur">
      <div className="relative mx-auto h-16 w-full max-w-350">
        {/* RTL start (right): the phone menu below md, the sidebar toggle from md. */}
        <div className="absolute inset-y-0 start-0 z-20 flex items-center ps-4 sm:ps-6">
          <DesktopSidebarToggle />
          <Suspense fallback={<MobileMenu pathname={null} search="" />}>
            <SiteMobileMenu />
          </Suspense>
        </div>
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <Suspense
            fallback={
              <Link href="/" className={logoLinkClass}>
                <Wordmark />
              </Link>
            }
          >
            <FeedHomeLink className={logoLinkClass}>
              <Wordmark />
            </FeedHomeLink>
          </Suspense>
        </div>
        {/* RTL end (left): desktop nav and the sign-up / login pills, same vertical band as the menu. */}
        <div className="absolute inset-y-0 end-0 z-20 flex items-center gap-3 pe-4 sm:pe-6">
          <Suspense fallback={<SiteNavFallback />}>
            <SiteNav />
          </Suspense>
          <HeaderAuthButtons />
        </div>
      </div>
    </header>
  );
}
