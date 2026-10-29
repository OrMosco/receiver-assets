"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type RefObject, type TransitionEvent } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/button";
import { BellIcon, CloseIcon, MapIcon } from "@/components/icons";
import { mapHref } from "@/lib/filters";

const MD_QUERY = "(min-width: 48rem)";
const SHEET_MS = 300;

const halfClass =
  "inline-flex h-full min-w-0 flex-1 items-center justify-center gap-2 px-3 text-button text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:bg-primary-hover focus-visible:outline-none motion-reduce:transition-none";

const fieldClass =
  "h-9 w-full rounded-lg border border-input bg-surface px-3 text-body text-foreground outline-none focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function FeedActionPill() {
  const searchParams = useSearchParams();
  const alertRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const closeSheet = useCallback(() => setOpen(false), []);

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-feed-pill z-30 flex justify-center px-4 md:hidden">
        <div className="pointer-events-auto w-85 max-w-full rounded-full shadow-lg focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-surface">
          <div className="flex h-14 overflow-hidden rounded-full bg-primary text-primary-foreground" role="group" aria-label="פעולות חיפוש">
            <button
              ref={alertRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={() => {
                if (window.matchMedia(MD_QUERY).matches) return;
                setOpen(true);
              }}
              className={halfClass}
            >
              <BellIcon className="h-5 w-5" />
              התראה
            </button>
            <span aria-hidden className="my-3 w-px shrink-0 self-stretch bg-primary-foreground" />
            <Link href={mapHref(searchParams.toString())} className={halfClass}>
              <MapIcon className="h-5 w-5" />
              מפה
            </Link>
          </div>
        </div>
      </div>
      {open ? <AlertSheet opener={alertRef} onClose={closeSheet} /> : null}
    </>
  );
}

function AlertSheet({ opener, onClose }: { opener: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const titleId = useId();
  const emailId = useId();
  const portalRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const [closing, setClosing] = useState(false);
  const reduceMotion = useRef(false);

  const requestClose = useCallback(() => {
    if (reduceMotion.current) {
      onClose();
      return;
    }
    setClosing((current) => {
      if (current) return current;
      return true;
    });
    setShown(false);
  }, [onClose]);

  useEffect(() => {
    reduceMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion.current) {
      setShown(true);
      return;
    }
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const media = window.matchMedia(MD_QUERY);
    function onChange() {
      if (media.matches) onClose();
    }
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [onClose]);

  useEffect(() => {
    if (!closing || reduceMotion.current) return;
    const timer = window.setTimeout(onClose, SHEET_MS);
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  useEffect(() => {
    const unlock = lockPageScroll();
    const release = inertOutside(portalRef.current);
    const alertButton = opener.current;
    return () => {
      release();
      unlock();
      alertButton?.focus();
    };
  }, [opener]);

  useEffect(() => {
    const dialog = dialogRef.current;
    function focusable(): HTMLElement[] {
      if (!dialog) return [];
      return [...dialog.querySelectorAll<HTMLElement>("button, [href], input, select, textarea")].filter(
        (element) => !element.hasAttribute("disabled"),
      );
    }
    focusable()[0]?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [requestClose]);

  function onTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || !closing) return;
    if (event.propertyName !== "transform" && event.propertyName !== "translate") return;
    onClose();
  }

  const portalTarget = typeof document === "undefined" ? null : document.body;
  if (!portalTarget) return null;

  return createPortal(
    <div ref={portalRef} className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label="סגירה"
        onClick={requestClose}
        className={`absolute inset-0 bg-foreground/40 transition-opacity duration-300 motion-reduce:transition-none ${shown ? "opacity-100" : "opacity-0"}`}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onTransitionEnd={onTransitionEnd}
        className={`absolute inset-x-0 bottom-0 flex max-h-sheet flex-col rounded-t-2xl bg-card text-card-foreground shadow-lg transition duration-300 ease-out motion-reduce:transition-none ${shown ? "translate-y-0" : "translate-y-full"}`}
      >
        <div className="flex shrink-0 items-center border-b border-border px-4 py-3">
          <Button variant="secondary" className="w-9 px-0" aria-label="סגירה" onClick={requestClose}>
            <CloseIcon />
          </Button>
        </div>
        <div className="overflow-y-auto px-4 pt-4 pb-sheet-safe">
          <h2 id={titleId} className="text-h3 text-title">
            קבלו התראה על נכסים חדשים שמתאימים לחיפוש
          </h2>
          <form
            className="mt-4 flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            <div>
              <label htmlFor={emailId} className="block text-body font-medium text-foreground">
                אימייל
              </label>
              <input
                id={emailId}
                name="email"
                type="email"
                dir="ltr"
                autoComplete="email"
                inputMode="email"
                className={`${fieldClass} mt-2 text-start`}
              />
            </div>
            <Button type="button" disabled className="w-full cursor-not-allowed px-4" aria-label="שמירה, בקרוב">
              בקרוב
            </Button>
          </form>
        </div>
      </div>
    </div>,
    portalTarget,
  );
}

function lockPageScroll(): () => void {
  const scrollY = window.scrollY;
  const { style } = document.body;
  const previous = {
    position: style.position,
    top: style.top,
    left: style.left,
    right: style.right,
    width: style.width,
    overflow: style.overflow,
  };
  style.position = "fixed";
  style.top = `-${scrollY}px`;
  style.left = "0";
  style.right = "0";
  style.width = "100%";
  style.overflow = "hidden";
  return () => {
    style.position = previous.position;
    style.top = previous.top;
    style.left = previous.left;
    style.right = previous.right;
    style.width = previous.width;
    style.overflow = previous.overflow;
    window.scrollTo(0, scrollY);
  };
}

function inertOutside(portal: HTMLElement | null): () => void {
  const touched: HTMLElement[] = [];
  for (const child of document.body.children) {
    if (!(child instanceof HTMLElement) || child === portal) continue;
    child.setAttribute("inert", "");
    child.setAttribute("aria-hidden", "true");
    touched.push(child);
  }
  return () => {
    for (const child of touched) {
      child.removeAttribute("inert");
      child.removeAttribute("aria-hidden");
    }
  };
}
