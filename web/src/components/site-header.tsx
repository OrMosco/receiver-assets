import Link from "next/link";
import { Suspense } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { DesktopSidebarToggle } from "@/components/desktop-sidebar";
import { FeedHomeLink } from "@/components/feed-view";
import { HeaderAuthButtons } from "@/components/header-auth-buttons";
import { MobileMenu, SiteMobileMenu } from "@/components/mobile-menu";

const logoLinkClass =
  "pointer-events-auto inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Wordmark() {
  return <BrandLogo />;
}

export function SiteHeader({ chatEnabled = false }: { chatEnabled?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 pt-safe backdrop-blur">
      {/* Desktop sidebar toggle. Anchored to the viewport edge, not the centered column, so it shares
          the sidebar's icon column: px-2 then a w-12 square, the same as every rail row below it. */}
      <div className="absolute inset-x-0 bottom-0 z-30 pointer-events-none hidden h-16 items-center ps-2 md:flex">
        <DesktopSidebarToggle />
      </div>
      <div className="relative mx-auto h-16 w-full max-w-350">
        {/* RTL start (right): the phone menu. Below md only. */}
        <div className="absolute inset-y-0 start-0 z-20 flex items-center ps-4 sm:ps-6">
          <Suspense fallback={<MobileMenu pathname={null} search="" chatEnabled={chatEnabled} />}>
            <SiteMobileMenu chatEnabled={chatEnabled} />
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
        {/* RTL end (left): the desktop sign-up / login pills, same vertical band as the menu. */}
        <div className="absolute inset-y-0 end-0 z-20 flex items-center pe-4 sm:pe-6">
          <HeaderAuthButtons />
        </div>
      </div>
    </header>
  );
}
