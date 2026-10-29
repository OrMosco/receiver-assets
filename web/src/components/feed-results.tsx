"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { buttonClass } from "@/components/button";
import { useFavoriteIds } from "@/components/favorite-store";
import { PropertyCard } from "@/components/property-card";
import type { PropertyListItem } from "@/lib/data/repository";
import { feedHref, filtersFromUrlSearchParams, hasFeedFilters, type FeedView } from "@/lib/filters";
import { activeCountLabel, foundPropertiesLabel } from "@/lib/labels";

export function FeedResults({ properties }: { properties: PropertyListItem[] }) {
  const searchParams = useSearchParams();
  const filters = filtersFromUrlSearchParams(searchParams);
  const favoriteIds = useFavoriteIds();
  const visible = filters.saved
    ? properties.filter((property) => favoriteIds.includes(property.id))
    : properties;
  const view: FeedView = searchParams.get("view") === "list" ? "list" : "cards";
  const filtered = hasFeedFilters(filters);

  return (
    <>
      <div className="pb-feed-pill md:hidden">
        <p className="mb-4 text-sm text-muted">{activeCountLabel(visible.length)}</p>
        {visible.length === 0 ? (
          <EmptyFeed filtered={filtered} view={view} />
        ) : view === "list" ? (
          <PropertyList properties={visible} />
        ) : (
          <ul className="grid grid-cols-1 gap-6">
            {visible.map((property) => (
              <li key={property.id}>
                <PropertyCard property={property} layout="cards" />
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="hidden md:block">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" aria-atomic="true" className="text-body text-foreground">
            {foundPropertiesLabel(visible.length)}
          </p>
          <Link
            href={feedHref({ view })}
            className="rounded-lg text-button text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            נקה את כל הפילטרים
          </Link>
        </div>
        {visible.length === 0 ? (
          <EmptyFeed filtered={filtered} view={view} />
        ) : view === "list" ? (
          <PropertyList properties={visible} />
        ) : (
          <ul className="grid grid-cols-2 gap-4 pb-6 lg:grid-cols-4 lg:gap-6">
            {visible.map((property) => (
              <li key={property.id} className="min-w-0">
                <PropertyCard property={property} layout="cards" frame="feature" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function PropertyList({ properties }: { properties: PropertyListItem[] }) {
  return (
    <ul className="flex flex-col gap-3 pb-6">
      {properties.map((property) => (
        <li key={property.id}>
          <PropertyCard property={property} layout="list" />
        </li>
      ))}
    </ul>
  );
}

function EmptyFeed({ filtered, view }: { filtered: boolean; view: FeedView }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card px-4 py-10 text-center">
      <p className="text-h2 text-title">אין מכרזים פעילים</p>
      <p className="mt-2 text-sm leading-6 text-muted">
        {filtered
          ? "אין נכסים פעילים התואמים את הסינון."
          : "אין כרגע מכרזים פעילים. אפשר להירשם להתראות ולקבל עדכון כשמכרז חדש יפורסם."}
      </p>
      <Link href={filtered ? feedHref({ view }) : "/alerts"} className={`mt-4 ${buttonClass("secondary")}`}>
        {filtered ? "ניקוי סינון" : "הרשמה להתראות"}
      </Link>
    </div>
  );
}
