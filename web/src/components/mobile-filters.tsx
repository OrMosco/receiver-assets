"use client";

import { useCallback, useEffect, useId, useRef, useState, type TransitionEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ChevronDownIcon, CloseIcon, SlidersIcon } from "@/components/icons";
import { feedHref, type FeedView } from "@/lib/filters";
import { propertyTypeLabel } from "@/lib/labels";
import { applyActiveFilters, feedFacets, type PropertyFilters } from "@/lib/query";
import type { PropertyListItem } from "@/lib/data/repository";
import type { Area, PropertyType } from "@/lib/types";

type Sheet = "type" | "city" | "all";
type Phase = "enter" | "open" | "closing";

const SHEET_MS = 300;

export function MobileFilters({
  listings,
  filters,
  areas,
  view,
}: {
  listings: PropertyListItem[];
  filters: PropertyFilters;
  areas: Area[];
  view: FeedView;
}) {
  const router = useRouter();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const phaseRef = useRef<Phase>("enter");
  const closeTimer = useRef<number | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [phase, setPhase] = useState<Phase>("enter");
  const [draftTypes, setDraftTypes] = useState<PropertyType[]>(filters.propertyTypes);
  const [draftCities, setDraftCities] = useState<string[]>(filters.cities);

  const facets = feedFacets(listings);
  const types = facets.types.length >= 2 ? facets.types : [];
  const cities = facets.cities.length >= 2 ? facets.cities : [];
  const activeCount = filters.propertyTypes.length + filters.cities.length;

  const setPhaseBoth = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const finishClose = useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setSheet(null);
    setPhaseBoth("enter");
  }, [setPhaseBoth]);

  const requestClose = useCallback(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishClose();
      return;
    }
    setPhaseBoth("closing");
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => finishClose(), SHEET_MS);
  }, [finishClose, setPhaseBoth]);

  useEffect(() => {
    if (!sheet) return;
    const dialog = dialogRef.current;
    const opener = openerRef.current;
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
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      opener?.focus();
    };
  }, [sheet, requestClose]);

  function open(next: Sheet, opener: HTMLButtonElement) {
    openerRef.current = opener;
    setDraftTypes(filters.propertyTypes);
    setDraftCities(filters.cities);
    setSheet(next);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhaseBoth("open");
      return;
    }
    setPhaseBoth("enter");
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setPhaseBoth("open"));
    });
  }

  function onSheetTransition(event: TransitionEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.propertyName !== "transform" && event.propertyName !== "translate") return;
    if (phaseRef.current === "closing") finishClose();
  }

  function clearDraft() {
    if (sheet === "type" || sheet === "all") setDraftTypes([]);
    if (sheet === "city" || sheet === "all") setDraftCities([]);
  }

  function apply() {
    router.push(
      feedHref({
        areaId: filters.areaId,
        propertyTypes: sheet === "city" ? filters.propertyTypes : draftTypes,
        cities: sheet === "type" ? filters.cities : draftCities,
        view,
      }),
    );
    requestClose();
  }

  const count = applyActiveFilters(
    listings,
    {
      areaId: filters.areaId,
      propertyTypes: sheet === "city" ? filters.propertyTypes : draftTypes,
      cities: sheet === "type" ? filters.cities : draftCities,
    },
    areas,
  ).length;

  const portalTarget = typeof document === "undefined" ? null : document.body;
  const title = sheet === "type" ? "קטגוריה" : sheet === "city" ? "עיר" : "מסננים";
  const shown = phase === "open";

  return (
    <div className="sticky top-16 z-30 -mx-4 mb-4 flex items-center gap-2 border-b border-border bg-card px-4 py-2 sm:-mx-6 sm:px-6 md:hidden">
      <FiltersButton count={activeCount} onOpen={(opener) => open("all", opener)} />
      <div className="scroll-touch flex min-w-0 flex-1 gap-2 overflow-x-auto overscroll-x-contain">
        {types.length > 0 ? (
          <FilterPill
            label={pillLabel(
              "קטגוריה",
              filters.propertyTypes,
              (value) => propertyTypeLabel(value as PropertyType),
            )}
            pressed={filters.propertyTypes.length > 0}
            onOpen={(opener) => open("type", opener)}
          />
        ) : null}
        {cities.length > 0 ? (
          <FilterPill
            label={pillLabel("עיר", filters.cities, (value) => value)}
            pressed={filters.cities.length > 0}
            onOpen={(opener) => open("city", opener)}
          />
        ) : null}
      </div>
      {sheet && portalTarget
        ? createPortal(
            <div className="fixed inset-0 z-50">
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
                onTransitionEnd={onSheetTransition}
                className={`absolute flex flex-col bg-card text-card-foreground shadow transition duration-300 ease-out motion-reduce:transition-none ${
                  sheet === "all" ? "inset-0" : "inset-x-0 bottom-0 max-h-128 rounded-t-3xl"
                } ${shown ? "translate-y-0" : "translate-y-full"}`}
              >
                <div className="grid shrink-0 grid-cols-3 items-center border-b border-border px-4 py-3">
                  <button
                    type="button"
                    aria-label="סגירה"
                    onClick={requestClose}
                    className="inline-flex h-9 w-9 items-center justify-center justify-self-start rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <CloseIcon />
                  </button>
                  <h2 id={titleId} className="text-center text-h3 font-bold text-foreground">
                    {title}
                  </h2>
                  {sheet === "all" ? (
                    <span />
                  ) : (
                    <button
                      type="button"
                      onClick={clearDraft}
                      className="justify-self-end text-button text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      מחיקה
                    </button>
                  )}
                </div>
                <div className="flex-1 overflow-y-auto px-4 py-4">
                  {sheet === "all" ? (
                    <div className="flex flex-col gap-6">
                      {types.length > 0 ? (
                        <section>
                          <h3 className="mb-3 text-h3 text-foreground">קטגוריה</h3>
                          <div className="flex flex-wrap gap-2">
                            {types.map((facet) => (
                              <SelectChip
                                key={facet.type}
                                label={propertyTypeLabel(facet.type)}
                                pressed={draftTypes.includes(facet.type)}
                                onClick={() => setDraftTypes((current) => toggle(current, facet.type))}
                              />
                            ))}
                          </div>
                        </section>
                      ) : null}
                      {cities.length > 0 ? (
                        <section>
                          <h3 className="mb-3 text-h3 text-foreground">עיר</h3>
                          <div className="flex flex-wrap gap-2">
                            {cities.map((facet) => (
                              <SelectChip
                                key={facet.city}
                                label={facet.city}
                                pressed={draftCities.includes(facet.city)}
                                onClick={() => setDraftCities((current) => toggle(current, facet.city))}
                              />
                            ))}
                          </div>
                        </section>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {sheet === "type"
                        ? types.map((facet) => (
                            <SelectChip
                              key={facet.type}
                              label={propertyTypeLabel(facet.type)}
                              pressed={draftTypes.includes(facet.type)}
                              onClick={() => setDraftTypes((current) => toggle(current, facet.type))}
                            />
                          ))
                        : cities.map((facet) => (
                            <SelectChip
                              key={facet.city}
                              label={facet.city}
                              pressed={draftCities.includes(facet.city)}
                              onClick={() => setDraftCities((current) => toggle(current, facet.city))}
                            />
                          ))}
                    </div>
                  )}
                </div>
                <div className="sticky bottom-0 flex shrink-0 items-center gap-3 border-t border-border bg-card px-4 py-3">
                  {sheet === "all" ? (
                    <button
                      type="button"
                      onClick={clearDraft}
                      className="shrink-0 text-button text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      הסרת המסננים
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={apply}
                    className={resultsButtonClass(sheet === "all" ? "ms-auto w-2/3" : "w-full")}
                  >
                    {`הצגת ${count} תוצאות`}
                  </button>
                </div>
              </div>
            </div>,
            portalTarget,
          )
        : null}
    </div>
  );
}

function FiltersButton({ count, onOpen }: { count: number; onOpen: (opener: HTMLButtonElement) => void }) {
  if (count === 0) {
    return (
      <button
        type="button"
        onClick={(event) => onOpen(event.currentTarget)}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-chip text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <SlidersIcon className="h-4 w-4" />
        מסננים
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-label={`מסננים, ${count} בחירות`}
      onClick={(event) => onOpen(event.currentTarget)}
      className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <SlidersIcon className="h-4 w-4" />
      <span className="absolute -top-1 -end-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-micro text-primary-foreground">
        {count}
      </span>
    </button>
  );
}

function FilterPill({
  label,
  pressed,
  onOpen,
}: {
  label: string;
  pressed: boolean;
  onOpen: (opener: HTMLButtonElement) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={(event) => onOpen(event.currentTarget)}
      className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        pressed ? "bg-primary text-primary-foreground" : "border border-border bg-card text-foreground"
      }`}
    >
      {label}
      <ChevronDownIcon className="h-4 w-4" />
    </button>
  );
}

function SelectChip({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex h-9 items-center rounded-lg px-3 text-chip text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        pressed ? "border-2 border-foreground bg-card" : "border border-border bg-card"
      }`}
    >
      {label}
    </button>
  );
}

function resultsButtonClass(width: string): string {
  return `inline-flex h-12 ${width} shrink-0 items-center justify-center rounded-lg bg-primary text-button text-primary-foreground shadow hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`;
}

function pillLabel(name: string, selected: readonly string[], valueLabel: (value: string) => string): string {
  if (selected.length === 0) return name;
  if (selected.length === 1) return valueLabel(selected[0]);
  return `${name} (${selected.length})`;
}

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}
