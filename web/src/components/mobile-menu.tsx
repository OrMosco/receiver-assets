"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { BellIcon, BuildingIcon, CloseIcon, MenuIcon } from "@/components/icons";

const items = [
  {
    href: "/",
    label: "נכסים",
    hint: "כל הנכסים הפעילים",
    icon: <BuildingIcon className="h-5 w-5" />,
    isCurrent: (pathname: string) => pathname === "/" || pathname.startsWith("/properties"),
  },
  {
    href: "/alerts",
    label: "התראות",
    hint: "עדכון במייל על נכס חדש באזור",
    icon: <BellIcon className="h-5 w-5" />,
    isCurrent: (pathname: string) => pathname.startsWith("/alerts"),
  },
] as const;

/** The header slot: reads the current path for the active item. */
export function SiteMobileMenu() {
  return <MobileMenu pathname={usePathname()} />;
}

/** Mobile header menu. A dropdown under the 4rem header; closes on a link, Escape, or a tap outside. */
export function MobileMenu({ pathname }: { pathname: string | null }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="md:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-label={open ? "סגירת התפריט" : "תפריט"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-foreground hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {open ? <CloseIcon className="h-5 w-5" /> : <MenuIcon />}
      </button>
      {open ? (
        <nav
          id={panelId}
          aria-label="תפריט ראשי"
          className="fixed inset-x-0 top-16 z-50 border-b border-border bg-card px-4 py-3 shadow-lg"
        >
          <ul className="flex flex-col gap-1">
            {items.map((item) => {
              const current = pathname ? item.isCurrent(pathname) : false;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={`flex min-h-14 items-center gap-3 rounded-xl px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      current ? "bg-tint text-title" : "text-foreground hover:bg-secondary"
                    }`}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-title/15 text-title">
                      {item.icon}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-h3">{item.label}</span>
                      <span className="truncate text-caption text-muted">{item.hint}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
