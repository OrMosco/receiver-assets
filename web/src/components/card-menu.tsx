"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { EllipsisIcon } from "@/components/icons";

export type CardMenuItem =
  | { kind: "link"; label: string; href: string; external?: boolean }
  | { kind: "copy"; label: string; value: string };

export function CardMenu({ items }: { items: CardMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onScroll() {
      setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 176;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const top = rect.bottom + 4;
    setPosition({ top, left });
    setOpen(true);
  }

  async function copyValue(value: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      /* clipboard can be unavailable; the menu still closes */
    }
    setOpen(false);
  }

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label="פעולות נוספות"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          toggle();
        }}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border/50 bg-card/95 text-muted-foreground shadow-sm backdrop-blur-sm hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <EllipsisIcon />
      </button>
      {open && position ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          dir="rtl"
          style={{ top: position.top, left: position.left }}
          className="fixed z-[100] min-w-[11rem] rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {items.map((item) =>
            item.kind === "copy" ? (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => copyValue(item.value)}
                className="flex w-full items-center rounded-sm px-2 py-1.5 text-start text-sm hover:bg-accent"
              >
                {item.label}
              </button>
            ) : item.external ? (
              <a
                key={item.label}
                role="menuitem"
                href={item.href}
                target={item.href.startsWith("mailto:") ? undefined : "_blank"}
                rel={item.href.startsWith("mailto:") ? undefined : "noopener noreferrer"}
                onClick={() => setOpen(false)}
                className="flex items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
              >
                {item.label}
              </a>
            ) : (
              <Link
                key={item.label}
                role="menuitem"
                href={item.href}
                onClick={() => setOpen(false)}
                className="flex items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
              >
                {item.label}
              </Link>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
