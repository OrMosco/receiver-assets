"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SearchIcon } from "@/components/icons";
import { FEED_QUERY_MAX_LENGTH, queryFromSearchParam } from "@/lib/filters";

const PLACEHOLDER = "חיפוש לפי עיר, כתובת או גוש/חלקה";

export function FeedSearch({ className = "" }: { className?: string }) {
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlQuery = queryFromSearchParam(searchParams.get("q"));
  const [value, setValue] = useState(urlQuery);
  const timer = useRef<number | null>(null);
  const focused = useRef(false);

  useEffect(() => {
    if (focused.current) return;
    setValue(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  function write(next: string) {
    const clipped = next.slice(0, FEED_QUERY_MAX_LENGTH);
    const stored = clipped.trim() ? clipped : "";
    const current = searchParams.get("q") ?? "";
    if (stored === current) return;
    const params = new URLSearchParams(searchParams.toString());
    if (stored) params.set("q", stored);
    else params.delete("q");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function schedule(next: string) {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => write(next), 250);
  }

  return (
    <div role="search" className={className}>
      <label htmlFor={id} className="sr-only">
        {PLACEHOLDER}
      </label>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={FEED_QUERY_MAX_LENGTH}
          placeholder={PLACEHOLDER}
          value={value}
          onFocus={() => {
            focused.current = true;
          }}
          onBlur={() => {
            focused.current = false;
            const trimmed = value.trim().slice(0, FEED_QUERY_MAX_LENGTH);
            if (trimmed !== value) setValue(trimmed);
            if (timer.current !== null) window.clearTimeout(timer.current);
            write(trimmed);
          }}
          onChange={(event) => {
            const next = event.target.value;
            setValue(next);
            schedule(next);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (timer.current !== null) window.clearTimeout(timer.current);
            write(value);
          }}
          className="h-9 w-full rounded-lg border border-border bg-surface ps-9 pe-3 text-body text-foreground placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
    </div>
  );
}
