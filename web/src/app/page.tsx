import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { buttonClass } from "@/components/button";
import { BuildingIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { HeroCarousel } from "@/components/hero-carousel";
import { MobileFilters } from "@/components/mobile-filters";
import { FeedSearch } from "@/components/feed-search";
import { FeedViewMemory, FeedViewSwitch } from "@/components/feed-view";
import { PropertyCard } from "@/components/property-card";
import { getRepository, readRequestData } from "@/lib/data";
import { feedHref, filtersFromSearchParams, viewFromSearchParams, type FeedView } from "@/lib/filters";
import { heroContent } from "@/lib/hero";
import { activeCountLabel, propertyTypeLabel } from "@/lib/labels";
import { applyActiveFilters, feedFacets, type PropertyFilters } from "@/lib/query";
import type { PropertyListItem } from "@/lib/data/repository";

export default function HomePage(props: PageProps<"/">) {
  return (
    <>
      <div className="hidden md:block">
        <PageHeader title="נכסים פעילים" icon={<BuildingIcon />} />
      </div>
      <div className="mx-auto w-full max-w-350 px-4 pt-2 sm:px-6">
        <Suspense fallback={null}>
          <FeedViewMemory />
        </Suspense>
        <Suspense fallback={<FeedFallback />}>
          <PropertyFeed searchParams={props.searchParams} />
        </Suspense>
      </div>
    </>
  );
}

async function PropertyFeed({
  searchParams,
}: {
  searchParams: PageProps<"/">["searchParams"];
}) {
  const resolved = await searchParams;
  const filters = filtersFromSearchParams(resolved);
  const view = viewFromSearchParams(resolved);
  const { listings, properties, areas } = await readRequestData(async () => {
    const repository = getRepository();
    const active = await repository.listActiveProperties({
      areaId: null,
      cities: [],
      propertyTypes: [],
    });
    const areas = filters.areaId ? await repository.listAreas() : [];
    return { listings: active, properties: applyActiveFilters(active, filters, areas), areas };
  });
  const filtered = Boolean(
    filters.areaId || filters.cities.length > 0 || filters.propertyTypes.length > 0 || filters.q,
  );

  return (
    <>
      {filtered ? null : <HeroCarousel content={heroContent(listings)} />}
      <MobileFilters listings={listings} filters={filters} areas={areas} view={view} />
      <FilterBar listings={listings} filters={filters} view={view} />
      <p className="mb-4 text-sm text-muted">{activeCountLabel(properties.length)}</p>
      {properties.length === 0 ? (
        <EmptyFeed filtered={filtered} view={view} />
      ) : view === "list" ? (
        <ul className="flex flex-col gap-3 pb-6">
          {properties.map((property) => (
            <li key={property.id}>
              <PropertyCard property={property} layout="list" />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-1 gap-6 pb-6 md:grid-cols-2 lg:grid-cols-3">
          {properties.map((property) => (
            <li key={property.id} className="h-full min-w-0">
              <PropertyCard property={property} layout="cards" />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function FilterBar({
  listings,
  filters,
  view,
}: {
  listings: PropertyListItem[];
  filters: PropertyFilters;
  view: FeedView;
}) {
  const { cities, types } = feedFacets(listings);
  const showTypes = types.length >= 2;
  const showCities = cities.length >= 2;
  const typeTotal = types.reduce((sum, facet) => sum + facet.count, 0);
  const cityTotal = cities.reduce((sum, facet) => sum + facet.count, 0);
  const q = filters.q;

  return (
    <div className="mb-6 hidden items-center gap-4 py-4 md:flex">
      <FeedSearch className="w-80 shrink-0 lg:w-96" />
      <div className="flex min-w-0 flex-1 flex-col gap-4 lg:flex-row lg:items-start lg:gap-8">
      {showTypes ? (
        <nav aria-label="סוג נכס" className="min-w-0 shrink-0">
          <p className="mb-2 text-label tracking-wide text-muted uppercase">סוג נכס</p>
          <div className="flex flex-wrap gap-2">
            <FilterChip
              href={feedHref({ areaId: filters.areaId, cities: filters.cities, view, q })}
              current={filters.propertyTypes.length === 0}
            >
              {chipCount("הכל", typeTotal)}
            </FilterChip>
            {types.map((facet) => (
              <FilterChip
                key={facet.type}
                href={feedHref({
                  areaId: filters.areaId,
                  cities: filters.cities,
                  propertyTypes: preservedSelection(filters.propertyTypes, facet.type),
                  view,
                  q,
                })}
                current={filters.propertyTypes.includes(facet.type)}
              >
                {chipCount(propertyTypeLabel(facet.type), facet.count)}
              </FilterChip>
            ))}
          </div>
        </nav>
      ) : null}
      {showCities ? (
        <nav aria-label="אזור" className="min-w-0 lg:flex-1">
          <p className="mb-2 text-label tracking-wide text-muted uppercase">אזור</p>
          <div className="flex flex-wrap gap-2">
            <FilterChip
              href={feedHref({ areaId: filters.areaId, propertyTypes: filters.propertyTypes, view, q })}
              current={filters.cities.length === 0}
            >
              {chipCount("הכל", cityTotal)}
            </FilterChip>
            {cities.map((facet) => (
              <FilterChip
                key={facet.city}
                href={feedHref({
                  areaId: filters.areaId,
                  cities: preservedSelection(filters.cities, facet.city),
                  propertyTypes: filters.propertyTypes,
                  view,
                  q,
                })}
                current={filters.cities.includes(facet.city)}
              >
                {chipCount(facet.city, facet.count)}
              </FilterChip>
            ))}
          </div>
        </nav>
      ) : null}
      </div>
      <FeedViewSwitch />
    </div>
  );
}

function chipCount(label: string, count: number): string {
  return `${label} (${count})`;
}

/** One selected value stays a single choice. Two or more stay in the URL, and a new value is added. */
function preservedSelection<T>(selected: readonly T[], value: T): T[] {
  if (selected.length >= 2) {
    return selected.includes(value) ? [...selected] : [...selected, value];
  }
  return [value];
}

function FilterChip({
  href,
  current,
  children,
}: {
  href: string;
  current: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "true" : undefined}
      className={`inline-flex h-9 shrink-0 items-center rounded-lg border px-3 text-button transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        current
          ? "border-primary bg-primary text-primary-foreground shadow hover:bg-primary-hover"
          : "border-border bg-surface text-foreground hover:border-primary/40 hover:bg-tint hover:text-title"
      }`}
    >
      {children}
    </Link>
  );
}

function EmptyFeed({ filtered, view }: { filtered: boolean; view: FeedView }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card px-4 py-10 text-center">
      <p className="text-h2 text-title">אין נכסים פעילים</p>
      <p className="mt-2 text-sm leading-6 text-muted">
        {filtered
          ? "אין נכסים פעילים התואמים את הסינון."
          : "אין כרגע נכסים פעילים. אפשר להירשם להתראות ולקבל עדכון כשנכס חדש יפורסם."}
      </p>
      <Link
        href={filtered ? feedHref({ view }) : "/alerts"}
        className={`mt-4 ${buttonClass("secondary")}`}
      >
        {filtered ? "ניקוי סינון" : "הרשמה להתראות"}
      </Link>
    </div>
  );
}

function FeedFallback() {
  return (
    <div className="py-4" aria-busy="true">
      <p className="sr-only">טוענים את הנכסים</p>
      <div className="mb-6 h-16 animate-pulse rounded-lg bg-secondary" />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        <div className="h-105 animate-pulse rounded-2xl bg-secondary" />
        <div className="hidden h-105 animate-pulse rounded-2xl bg-secondary md:block" />
        <div className="hidden h-105 animate-pulse rounded-2xl bg-secondary lg:block" />
      </div>
    </div>
  );
}
