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
    if (scroller && tab) {
      const tabBox = tab.getBoundingClientRect();
      const box = scroller.getBoundingClientRect();
      const fullyVisible = tabBox.left >= box.left + 12 && tabBox.right <= box.right - 12;
      if (!fullyVisible) {
        scroller.scrollBy({ left: tabBox.left - box.left - (box.width - tabBox.width) / 2 });
      }
    }
    if (!fromKeys.current) return;
    fromKeys.current = false;
    tab?.focus();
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

  return (
    <div>
      <div className="sticky top-header z-30 min-w-0">
        <div className="relative -mx-4 min-w-0 sm:-mx-6">
          <div
            ref={scrollerRef}
            role="tablist"
            aria-label="כרטיסיות הנכס"
            className="flex w-full min-w-0 snap-x snap-mandatory gap-1 overflow-x-auto overscroll-x-contain scroll-px-6 px-4 no-scrollbar sm:px-6"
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
                  className={`inline-flex shrink-0 snap-start items-center whitespace-nowrap border-b-2 px-3 py-3 text-button focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected ? "border-primary text-primary" : "border-transparent text-muted hover:text-title"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-surface to-transparent" />
          <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-surface to-transparent" />
        </div>
      </div>
      <div role="tabpanel" id={`mock-panel-${active}`} aria-labelledby={`mock-tab-${active}`} className="pt-5" tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
