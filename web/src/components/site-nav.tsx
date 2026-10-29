"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useStoredFeedView } from "@/components/feed-view";
import { feedHref, resolveFeedView } from "@/lib/filters";

const links = [
  {
    href: "/",
    label: "נכסים",
    isCurrent: (pathname: string) => pathname === "/" || pathname.startsWith("/properties"),
  },
  {
    href: "/alerts",
    label: "התראות",
    isCurrent: (pathname: string) => pathname.startsWith("/alerts"),
  },
] as const;

export function SiteNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return <NavChrome pathname={pathname} search={searchParams.toString()} />;
}

export function SiteNavFallback() {
  return <NavChrome pathname={null} search="" />;
}

function NavChrome({ pathname, search }: { pathname: string | null; search: string }) {
  const params = new URLSearchParams(search);
  const storedView = useStoredFeedView();
  const onFeed = pathname === "/";
  const homeView = resolveFeedView(onFeed ? params.get("view") : null, storedView);

  return (
    <nav className="hidden shrink-0 overflow-hidden rounded-lg border border-border md:flex" aria-label="ראשי">
      {links.map((link) => {
        const current = pathname ? link.isCurrent(pathname) : false;
        return (
          <Link
            key={link.href}
            href={link.href === "/" ? feedHref({ view: homeView }) : link.href}
            aria-current={current ? "page" : undefined}
            className={`inline-flex h-9 items-center px-3 text-button transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              current
                ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                : "text-muted hover:bg-tint hover:text-title"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
