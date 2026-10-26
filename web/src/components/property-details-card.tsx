"use client";

import { useId, useState } from "react";
import { Button } from "@/components/button";
import { ChevronDownIcon } from "@/components/icons";
import {
  detailListIsCollapsible,
  formatPropertyDetailValue,
  visiblePropertyDetails,
  type PropertyDetailItem,
} from "@/lib/property-details";

const sectionClass = "rounded-2xl border border-border bg-card p-5 shadow-sm";

export function PropertyDetailsCard({
  items,
  initiallyExpanded = false,
}: {
  items: readonly PropertyDetailItem[];
  initiallyExpanded?: boolean;
}) {
  const headingId = useId();
  const listId = useId();
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const collapsible = detailListIsCollapsible(items.length);
  const visible = visiblePropertyDetails(items, expanded);
  const summary =
    collapsible && !expanded
      ? `${visible.length} מתוך ${items.length} פרטים`
      : `${items.length} פרטים`;

  return (
    <section className={sectionClass} aria-labelledby={headingId}>
      <h2 id={headingId} className="text-h3 text-title">
        פרטי הנכס
      </h2>
      <p className="mt-1 text-meta text-muted" aria-live="polite">
        {summary}
      </p>
      <dl id={listId} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((item) => (
          <div key={item.label} className="min-w-0 rounded-lg bg-secondary px-3 py-3">
            <dt className="text-meta text-muted">{item.label}</dt>
            <dd
              className={`mt-1 text-body font-medium break-words text-foreground ${
                item.type === "text" ? "" : "tabular-nums"
              }`}
            >
              {formatPropertyDetailValue(item.value, item.type)}
            </dd>
          </div>
        ))}
      </dl>
      {collapsible ? (
        <Button
          variant="secondary"
          className="mt-4 w-full px-4 sm:w-auto"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((open) => !open)}
        >
          <ChevronDownIcon className={expanded ? "h-4 w-4 rotate-180" : "h-4 w-4"} />
          {expanded ? "הצג פחות" : `הצג עוד (${items.length - visible.length})`}
        </Button>
      ) : null}
    </section>
  );
}
