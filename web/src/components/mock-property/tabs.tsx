"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { MockAccessMode } from "@/lib/mock-property/locks";
import { mockPropertyHref, type MockTab, type MockTabId } from "@/lib/mock-property/view";

export function PropertyTabs({
  id,
  access,
  tabs,
  active,
  children,
}: {
  id: string;
  access: MockAccessMode;
  tabs: readonly MockTab[];
  active: MockTabId;
  children: ReactNode;
}) {
  const router = useRouter();
  const fromKeys = useRef(false);
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const tab = document.getElementById(`mock-tab-${active}`);
    if (!scroller || !tab) return;
    const desktop = window.matchMedia("(min-width: 40rem)").matches;
    if (desktop) {
      const tabBox = tab.getBoundingClientRect();
      const box = scroller.getBoundingClientRect();
      const fullyVisible = tabBox.left >= box.left + 12 && tabBox.right <= box.right - 12;
      if (!fullyVisible) {
        scroller.scrollBy({ left: tabBox.left - box.left - (box.width - tabBox.width) / 2 });
      }
    }
    if (!fromKeys.current) return;
    fromKeys.current = false;
    tab.focus();
  }, [active]);

  function select(tab: MockTabId, keyboard: boolean) {
    if (tab === active) return;
    fromKeys.current = keyboard;
    router.replace(mockPropertyHref(id, access, tab), { scroll: false });
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((tab) => tab.id === active);
    if (index < 0) return;
    let next = index;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else if (event.key === "ArrowLeft") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowRight") next = (index - 1 + tabs.length) % tabs.length;
    else return;
    event.preventDefault();
    const tab = tabs[next];
    if (tab) select(tab.id, true);
  }

  const columns = tabs.length === 4 || tabs.length === 2 ? "grid-cols-2" : tabs.length <= 1 ? "grid-cols-1" : "grid-cols-3";

  return (
    <div>
      <div className="sticky top-header z-30 min-w-0">
        <div className="relative min-w-0 sm:-mx-6">
          <div
            ref={scrollerRef}
            role="tablist"
            aria-label="כרטיסיות הנכס"
            className={`grid w-full min-w-0 gap-2 sm:flex sm:flex-nowrap sm:gap-1 sm:overflow-x-auto sm:overscroll-x-contain sm:snap-x sm:snap-mandatory sm:scroll-px-6 sm:px-6 no-scrollbar ${columns}`}
            onKeyDown={onKeyDown}
          >
            {tabs.map((tab) => {
              const selected = tab.id === active;
              return (
                <button
                  key={tab.id}
                  id={`mock-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`mock-panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => select(tab.id, false)}
                  className={`inline-flex w-full min-w-0 items-center justify-center whitespace-nowrap rounded-lg border px-2 py-2 text-button focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:shrink-0 sm:snap-start sm:justify-start sm:rounded-none sm:border-x-0 sm:border-t-0 sm:px-3 sm:py-3 ${
                    selected
                      ? "border-primary bg-primary text-primary-foreground sm:border-b-2 sm:bg-transparent sm:text-primary"
                      : "border-border bg-card text-foreground sm:border-b-2 sm:border-transparent sm:bg-transparent sm:text-muted sm:hover:text-title"
                  }`}
                >
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 hidden w-6 bg-gradient-to-r from-surface to-transparent sm:block" />
          <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-6 bg-gradient-to-l from-surface to-transparent sm:block" />
        </div>
      </div>
      <div role="tabpanel" id={`mock-panel-${active}`} aria-labelledby={`mock-tab-${active}`} className="pt-5" tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
