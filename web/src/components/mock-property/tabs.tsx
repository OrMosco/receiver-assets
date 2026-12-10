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

  useEffect(() => {
    const tab = document.getElementById(`mock-tab-${active}`);
    tab?.scrollIntoView({ inline: "nearest", block: "nearest" });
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
      <div className="sticky top-header z-30 -mx-4 border-b border-border bg-surface px-4 sm:-mx-6 sm:px-6">
        <div
          role="tablist"
          aria-label="כרטיסיות הנכס"
          className="flex gap-1 overflow-x-auto scroll-touch no-scrollbar"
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
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-button focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  selected ? "border-primary text-primary" : "border-transparent text-muted hover:text-title"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
      <div role="tabpanel" id={`mock-panel-${active}`} aria-labelledby={`mock-tab-${active}`} className="pt-5" tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
