import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { BuildingIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { PropertyCard } from "@/components/property-card";
import { getRepository, readRequestData } from "@/lib/data";
import { feedHref, filtersFromSearchParams, viewFromSearchParams, type FeedView } from "@/lib/filters";
import { activeCountLabel, propertyTypeLabel } from "@/lib/labels";
import { applyActiveFilters, feedFacets, type PropertyFilters } from "@/lib/query";
import type { PropertyListItem } from "@/lib/data/repository";

export default function HomePage(props: PageProps<"/">) {
  return (
    <>
      <PageHeader title="מכרזים פעילים" icon={<BuildingIcon />} />
      <div className="mx-auto w-full max-w-[1400px] px-4 pt-2 sm:px-6">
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
  const { listings, properties } = await readRequestData(async () => {
    const repository = getRepository();
    const active = await repository.listActiveProperties({
      areaId: null,
      city: null,
      propertyType: null,
    });
    const areas = filters.areaId ? await repository.listAreas() : [];
    return { listings: active, properties: applyActiveFilters(active, filters, areas) };
  });
  const filtered = Boolean(filters.areaId || filters.city || filters.propertyType);

  return (
    <>
      <FilterBar listings={listings} filters={filters} view={view} />
      <p className="mb-4 text-sm text-muted-foreground">{activeCountLabel(properties.length)}</p>
      {properties.length === 0 ? (
        <EmptyFeed filtered={filtered} />
      ) : view === "list" ? (
        <ul className="space-y-3 pb-6">
          {properties.map((property) => (
            <li key={property.id}>
              <PropertyCard property={property} layout="list" />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-1 gap-6 pb-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {properties.map((property) => (
            <li key={property.id}>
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
  if (!showTypes && !showCities) return null;

  const typeTotal = types.reduce((sum, facet) => sum + facet.count, 0);
  const cityTotal = cities.reduce((sum, facet) => sum + facet.count, 0);

  return (
    <div className="mb-6 flex flex-col gap-4 py-4 lg:flex-row lg:items-start lg:gap-8">
      {showTypes ? (
        <nav aria-label="סוג נכס" className="min-w-0 shrink-0">
          <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">סוג נכס</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <FilterChip
              href={feedHref({ areaId: filters.areaId, city: filters.city, view })}
              current={filters.propertyType === null}
            >
              {chipCount("הכל", typeTotal)}
            </FilterChip>
            {types.map((facet) => (
              <FilterChip
                key={facet.type}
                href={feedHref({
                  areaId: filters.areaId,
                  city: filters.city,
                  propertyType: facet.type,
                  view,
                })}
                current={filters.propertyType === facet.type}
              >
                {chipCount(propertyTypeLabel(facet.type), facet.count)}
              </FilterChip>
            ))}
          </div>
        </nav>
      ) : null}
      {showCities ? (
        <nav aria-label="אזור" className="min-w-0 lg:flex-1">
          <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">אזור</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <FilterChip
              href={feedHref({ areaId: filters.areaId, propertyType: filters.propertyType, view })}
              current={filters.city === null}
            >
              {chipCount("הכל", cityTotal)}
            </FilterChip>
            {cities.map((facet) => (
              <FilterChip
                key={facet.city}
                href={feedHref({
                  areaId: filters.areaId,
                  city: facet.city,
                  propertyType: filters.propertyType,
                  view,
                })}
                current={filters.city === facet.city}
              >
                {chipCount(facet.city, facet.count)}
              </FilterChip>
            ))}
          </div>
        </nav>
      ) : null}
    </div>
  );
}

function chipCount(label: string, count: number): string {
  return `${label} (${count})`;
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
      className={`inline-flex h-9 shrink-0 items-center rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        current
          ? "border-brand bg-brand text-white shadow hover:bg-brand-hover"
          : "border-border bg-background text-foreground hover:border-brand/40 hover:bg-brand-tint hover:text-brand-strong"
      }`}
    >
      {children}
    </Link>
  );
}

function EmptyFeed({ filtered }: { filtered: boolean }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card px-4 py-10 text-center">
      <p className="text-lg font-semibold text-brand-strong">אין מכרזים פעילים</p>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {filtered
          ? "אין נכסים פעילים התואמים את הסינון."
          : "אין כרגע מכרזים פעילים. אפשר להירשם להתראות ולקבל עדכון כשמכרז חדש יפורסם."}
      </p>
      <Link
        href={filtered ? "/" : "/alerts"}
        className="mt-4 inline-flex h-9 items-center justify-center rounded-md border border-input bg-transparent px-4 text-sm font-medium hover:bg-accent"
      >
        {filtered ? "ניקוי סינון" : "הרשמה להתראות"}
      </Link>
    </div>
  );
}

function FeedFallback() {
  return (
    <div className="py-4" aria-busy="true">
      <p className="sr-only">טוענים את המכרזים</p>
      <div className="mb-6 h-16 animate-pulse rounded-md bg-muted" />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <div className="mx-auto h-[420px] w-full max-w-[372px] animate-pulse rounded-2xl bg-muted" />
        <div className="mx-auto hidden h-[420px] w-full max-w-[372px] animate-pulse rounded-2xl bg-muted md:block" />
      </div>
    </div>
  );
}
