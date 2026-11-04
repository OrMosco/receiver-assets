"use client";

import Image from "next/image";
import { useEffect, useId, useRef, type KeyboardEvent, type TouchEvent } from "react";
import { Button } from "@/components/button";
import { ChevronIcon, CloseIcon } from "@/components/icons";
import {
  arrowKeyDelta,
  photoAlt,
  photoCounter,
  photoLabel,
  photoPositionLabel,
  pageDirection,
  stepIndex,
  swipeDelta,
} from "@/lib/photos";
import type { PropertyPhoto } from "@/lib/types";

/**
 * Fullscreen photo viewer on a native modal `<dialog>`. showModal() makes the
 * page behind it inert, Esc closes it (the `cancel` event), and Tab is kept
 * inside. On close, focus goes back to the control that opened it.
 */
export function PropertyLightbox({
  photos,
  title,
  index,
  open,
  onIndexChange,
  onClose,
}: {
  photos: readonly PropertyPhoto[];
  title: string;
  index: number;
  open: boolean;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const touchStartX = useRef<number | null>(null);
  const headingId = useId();
  const total = photos.length;
  const photo = photos[index];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      const active = document.activeElement;
      openerRef.current = active instanceof HTMLElement ? active : null;
      dialog.showModal();
      dialog.querySelector<HTMLElement>("[data-lightbox-close]")?.focus();
      const root = document.documentElement;
      const previousOverflow = root.style.overflow;
      root.style.overflow = "hidden";
      return () => {
        root.style.overflow = previousOverflow;
      };
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function handleClose() {
    onClose();
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener && opener.isConnected) opener.focus();
  }

  function go(delta: number) {
    onIndexChange(stepIndex(index, total, delta));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "Tab") {
      trapFocus(event);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      onIndexChange(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      onIndexChange(total - 1);
      return;
    }
    const delta = arrowKeyDelta(event.key, pageDirection());
    if (delta !== 0) {
      event.preventDefault();
      go(delta);
    }
  }

  function trapFocus(event: KeyboardEvent<HTMLDialogElement>) {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = Array.from(
      dialog.querySelectorAll<HTMLElement>("button:not([disabled]), [href], [tabindex]:not([tabindex='-1'])"),
    );
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !dialog.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  function onTouchStart(event: TouchEvent<HTMLDivElement>) {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  }

  function onTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = touchStartX.current;
    touchStartX.current = null;
    const end = event.changedTouches[0]?.clientX;
    if (start === null || end === undefined) return;
    const delta = swipeDelta(end - start, pageDirection());
    if (delta !== 0) go(delta);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={handleClose}
      onKeyDown={onKeyDown}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-title p-0 text-primary-foreground backdrop:bg-foreground/40"
    >
      {open && photo ? (
        <div className="flex h-full flex-col">
          <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3">
            <h2 id={headingId} className="min-w-0 truncate text-h3">
              {title}
            </h2>
            <div className="flex shrink-0 items-center gap-3">
              {total > 1 ? (
                <span dir="ltr" className="text-badge tabular-nums" aria-hidden>
                  {photoCounter(index, total)}
                </span>
              ) : null}
              <Button
                data-lightbox-close
                variant="secondary"
                className="w-9 px-0 text-foreground"
                aria-label="סגירת התצוגה המלאה"
                onClick={() => dialogRef.current?.close()}
              >
                <CloseIcon />
              </Button>
            </div>
          </div>
          <div
            className="relative min-h-0 flex-1 touch-pan-y"
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            <Image
              key={photo.id}
              src={photo.src}
              alt={photoAlt(photo, title, index, total)}
              fill
              sizes="100vw"
              quality={85}
              className="object-contain"
            />
            {total > 1 ? (
              <>
                <Button
                  variant="secondary"
                  className="absolute top-1/2 start-3 z-10 w-9 -translate-y-1/2 px-0 text-foreground shadow"
                  aria-label="התמונה הקודמת"
                  disabled={index === 0}
                  onClick={() => go(-1)}
                >
                  <ChevronIcon className="h-4 w-4 ltr:-scale-x-100" />
                </Button>
                <Button
                  variant="secondary"
                  className="absolute top-1/2 end-3 z-10 w-9 -translate-y-1/2 px-0 text-foreground shadow"
                  aria-label="התמונה הבאה"
                  disabled={index === total - 1}
                  onClick={() => go(1)}
                >
                  <ChevronIcon className="h-4 w-4 rtl:-scale-x-100" />
                </Button>
              </>
            ) : null}
          </div>
          <p className="shrink-0 px-4 py-3 text-center text-body">
            {photoLabel(photo)}
          </p>
          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {total > 1 ? photoPositionLabel(index, total) : ""}
          </p>
        </div>
      ) : null}
    </dialog>
  );
}
