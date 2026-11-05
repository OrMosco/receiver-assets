"use client";

import { useCallback, useEffect, useId, useRef, useState, type Ref } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { buttonClass } from "@/components/button";
import { FeedSearch } from "@/components/feed-search";
import { FeedViewSwitch } from "@/components/feed-view";
import { ChevronDownIcon, CloseIcon, MapIcon, SearchIcon } from "@/components/icons";
import { cityFromSearchParam, mapHref, needsOptionSearch, selectionChipLabel } from "@/lib/filters";
import { propertyTypeLabel } from "@/lib/labels";
import type { CityFacet, TypeFacet } from "@/lib/query";
import { isPropertyType } from "@/lib/types";

type FilterKey = "type" | "city";

type Option = { id: string; label: string; count: number };

export function DesktopFilterBar({ cities, types }: { cities: CityFacet[]; types: TypeFacet[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const openRootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<FilterKey | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const selectedCities = searchParams
    .getAll("city")
    .map((value) => cityFromSearchParam(value))
    .filter((value): value is string => value !== null);
  const selectedTypes = searchParams.getAll("type").filter(isPropertyType);
  const cityOptions = cities.map((facet) => ({ id: facet.city, label: facet.city, count: facet.count }));
  const typeOptions = types.map((facet) => ({
    id: facet.type,
    label: propertyTypeLabel(facet.type),
    count: facet.count,
  }));

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      if (openRootRef.current?.contains(event.target)) return;
      setOpen(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function writeParams(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    const query = params.toString();
    router.replace(query ? `/?${query}` : "/", { scroll: false });
  }

  function toggleCity(city: string) {
    const next = selectedCities.includes(city)
      ? selectedCities.filter((item) => item !== city)
      : [...selectedCities, city];
    writeParams((params) => {
      params.delete("city");
      for (const item of next) params.append("city", item);
    });
  }

  function toggleType(type: string) {
    if (!isPropertyType(type)) return;
    const next = selectedTypes.includes(type)
      ? selectedTypes.filter((item) => item !== type)
      : [...selectedTypes, type];
    writeParams((params) => {
      params.delete("type");
      for (const item of next) params.append("type", item);
    });
  }

  function toggleSaved() {
    writeParams((params) => {
      if (params.get("saved") === "1") params.delete("saved");
      else params.set("saved", "1");
    });
  }

  const saved = searchParams.get("saved") === "1";

  return (
    <div className="sticky top-header z-30 -mx-4 mb-4 hidden items-center gap-2 border-b border-border bg-surface px-4 py-3 sm:-mx-6 sm:px-6 md:flex">
      <FeedSearch className="w-56 shrink-0 lg:w-80" />
      {/* No overflow on this row: a scroll container clips the dropdowns and scrolls their search into the row. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2" role="group" aria-label="מסננים">
          {typeOptions.length >= 2 ? (
            <FilterPopover
              category="סוג נכס"
              options={typeOptions}
              selected={selectedTypes}
              open={open === "type"}
              rootRef={open === "type" ? openRootRef : undefined}
              onOpen={() => setOpen("type")}
              onClose={close}
              onToggle={toggleType}
              onClear={() => writeParams((params) => params.delete("type"))}
            />
          ) : null}
          {cityOptions.length >= 2 ? (
            <FilterPopover
              category="עיר"
              options={cityOptions}
              selected={selectedCities}
              open={open === "city"}
              rootRef={open === "city" ? openRootRef : undefined}
              onOpen={() => setOpen("city")}
              onClose={close}
              onToggle={toggleCity}
              onClear={() => writeParams((params) => params.delete("city"))}
            />
          ) : null}
          <button
            type="button"
            aria-pressed={saved}
            onClick={toggleSaved}
            className={chipClass(saved)}
          >
            <span>מועדפים</span>
            {saved ? <CloseIcon className="h-4 w-4" /> : null}
          </button>
        </div>
      <Link href={mapHref(searchParams.toString())} className={buttonClass("secondary", "shrink-0 px-3")}>
        <MapIcon className="h-4 w-4" />
        מפה
      </Link>
      <FeedViewSwitch />
    </div>
  );
}

function chipClass(active: boolean): string {
  const shared =
    "inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border px-3 text-button focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return active
    ? `${shared} border-primary bg-primary text-primary-foreground shadow hover:bg-primary-hover`
    : `${shared} border-border bg-surface text-foreground hover:bg-tint`;
}

function FilterPopover({
  category,
  options,
  selected,
  open,
  rootRef,
  onOpen,
  onClose,
  onToggle,
  onClear,
}: {
  category: string;
  options: Option[];
  selected: readonly string[];
  open: boolean;
  rootRef?: Ref<HTMLDivElement>;
  onOpen: () => void;
  onClose: () => void;
  onToggle: (id: string) => void;
  onClear: () => void;
}) {
  const panelId = useId();
  const titleId = useId();
  const searchId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const [query, setQuery] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setQuery("");
  }

  const selectedLabels = selected.map((id) => options.find((option) => option.id === id)?.label ?? id);
  const label = selectionChipLabel(category, selectedLabels);
  const active = selected.length > 0;
  const searchable = needsOptionSearch(options.length);
  const needle = searchable ? query.trim().toLocaleLowerCase("he") : "";
  const shown = needle
    ? options.filter((option) => option.label.toLocaleLowerCase("he").includes(needle))
    : options;

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    // The search when there is one, otherwise the first option. preventScroll keeps the bar still.
    panel?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        restoreFocus.current = true;
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = focusable(panel);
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
    return () => {
      document.removeEventListener("keydown", onKey);
      if (restoreFocus.current) trigger?.focus();
      restoreFocus.current = false;
    };
  }, [onClose, open]);

  function clearAndClose() {
    restoreFocus.current = true;
    onClear();
    onClose();
  }

  return (
    <div ref={rootRef} className="relative">
      <div
        className={`inline-flex h-9 max-w-full items-stretch rounded-lg border ${
          active
            ? "border-primary bg-primary text-primary-foreground shadow"
            : "border-border bg-surface text-foreground"
        }`}
      >
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={panelId}
          title={label}
          onClick={() => (open ? onClose() : onOpen())}
          className={`inline-flex h-9 min-w-0 max-w-56 items-center gap-1 rounded-lg px-3 text-button focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            active ? "hover:bg-primary-hover" : "hover:bg-tint"
          }`}
        >
          <span className="truncate">{label}</span>
          {active ? null : <ChevronDownIcon className="h-4 w-4 shrink-0" />}
        </button>
        {active ? (
          <button
            type="button"
            aria-label={`ניקוי ${category}`}
            onClick={clearAndClose}
            className="inline-flex h-9 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CloseIcon />
          </button>
        ) : null}
      </div>
      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-labelledby={titleId}
          className="absolute z-40 mt-2 w-72 rounded-lg border border-border bg-card p-3 text-card-foreground shadow-lg start-0"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <p id={titleId} className="text-label text-muted">
              {category}
            </p>
            <button
              type="button"
              onClick={onClear}
              className="rounded-lg text-button text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              נקה
            </button>
          </div>
          {searchable ? (
            <div className="relative mb-2">
              <label htmlFor={searchId} className="sr-only">
                חיפוש ב{category}
              </label>
              <SearchIcon className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                id={searchId}
                type="search"
                value={query}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="חיפוש"
                onChange={(event) => setQuery(event.target.value)}
                className="h-9 w-full rounded-lg border border-border bg-surface ps-9 pe-3 text-body text-foreground placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          ) : null}
          <ul className="max-h-64 overflow-y-auto">
            {shown.length === 0 ? (
              <li className="px-2 py-2 text-meta text-muted">אין התאמות</li>
            ) : (
              shown.map((option) => (
                <li key={option.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-tint">
                    <input
                      type="checkbox"
                      checked={selected.includes(option.id)}
                      onChange={() => onToggle(option.id)}
                      className="h-4 w-4 shrink-0 rounded-md accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span className="min-w-0 flex-1 truncate text-body text-foreground">{option.label}</span>
                    <span className="text-meta text-muted">{option.count}</span>
                  </label>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function focusable(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("button, input, [href], select, textarea")].filter(
    (element) => !element.hasAttribute("disabled"),
  );
}
