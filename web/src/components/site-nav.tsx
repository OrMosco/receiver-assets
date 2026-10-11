"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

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
  return <NavLinks pathname={pathname} />;
}

export function SiteNavFallback() {
  return <NavLinks pathname={null} />;
}

function NavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav className="flex shrink-0 items-center gap-1" aria-label="ראשי">
      {links.map((link) => {
        const current = pathname ? link.isCurrent(pathname) : false;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={current ? "page" : undefined}
            className={`rounded-full px-3 py-2 text-sm font-medium ${
              current ? "bg-pine text-white" : "text-ink hover:bg-line"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
