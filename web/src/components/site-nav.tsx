"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { GridIcon, ListIcon } from "@/components/icons";
import { MobileMenu } from "@/components/mobile-menu";
import { cityFromSearchParam, feedHref, type FeedView } from "@/lib/filters";
import { isPropertyType } from "@/lib/types";
import { isUuid } from "@/lib/validate";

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
  const area = params.get("area");
  const view: FeedView = params.get("view") === "list" ? "list" : "cards";
  const areaId = area && isUuid(area) ? area : null;
  const cities = params
    .getAll("city")
    .map((value) => cityFromSearchParam(value))
    .filter((value): value is string => value !== null);
  const propertyTypes = params.getAll("type").filter(isPropertyType);
  const onFeed = pathname === "/";

  return (
    <div className="flex shrink-0 items-center gap-2">
      {onFeed ? (
        <div className="flex overflow-hidden rounded-lg border border-border" role="group" aria-label="תצוגה">
          <ViewLink
            href={feedHref({ areaId, cities, propertyTypes, view: "cards" })}
            pressed={view === "cards"}
            label="תצוגת כרטיסים"
          >
            <GridIcon />
          </ViewLink>
          <ViewLink
            href={feedHref({ areaId, cities, propertyTypes, view: "list" })}
            pressed={view === "list"}
            label="תצוגת רשימה"
          >
            <ListIcon />
          </ViewLink>
        </div>
      ) : null}
      <nav className="hidden overflow-hidden rounded-lg border border-border md:flex" aria-label="ראשי">
        {links.map((link) => {
          const current = pathname ? link.isCurrent(pathname) : false;
          return (
            <Link
              key={link.href}
              href={link.href}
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
      <MobileMenu pathname={pathname} />
    </div>
  );
}

function ViewLink({
  href,
  pressed,
  label,
  children,
}: {
  href: string;
  pressed: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      aria-pressed={pressed}
      className={`inline-flex h-9 w-9 items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        pressed
          ? "bg-primary text-primary-foreground hover:bg-primary-hover"
          : "text-muted hover:bg-tint hover:text-title"
      }`}
    >
      {children}
    </Link>
  );
}
