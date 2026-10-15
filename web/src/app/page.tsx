import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { BuildingIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { PropertyCard } from "@/components/property-card";
import { getRepository, readRequestData } from "@/lib/data";
import { feedHref, filtersFromSearchParams, viewFromSearchParams, type FeedView } from "@/lib/filters";
import { activeCountLabel, areaOptionLabel, propertyTypeLabel } from "@/lib/labels";
import { compareAreas, type PropertyFilters } from "@/lib/query";
import { propertyTypes, type Area } from "@/lib/types";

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
  const { areas, properties } = await readRequestData(async () => {
    const repository = getRepository();
    const [areaList, listings] = await Promise.all([
      repository.listAreas(),
      repository.listActiveProperties(filters),
    ]);
    return { areas: areaList, properties: listings };
  });
  const filtered = Boolean(filters.areaId || filters.propertyType);
  const sortedAreas = [...areas].sort(compareAreas);

  return (
    <>
      <FilterBar areas={sortedAreas} filters={filters} view={view} />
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
  areas,
  filters,
  view,
}: {
  areas: Area[];
  filters: PropertyFilters;
  view: FeedView;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 py-4 lg:flex-row lg:items-start lg:gap-8">
      <nav aria-label="סוג נכס" className="min-w-0 shrink-0">
        <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">סוג נכס</p>
        <div className="flex gap-2 overflow-x-auto pb-1">
          <FilterChip
            href={feedHref({ areaId: filters.areaId, view })}
            current={filters.propertyType === null}
          >
            הכל
          </FilterChip>
          {propertyTypes.map((type) => (
            <FilterChip
              key={type}
              href={feedHref({ areaId: filters.areaId, propertyType: type, view })}
              current={filters.propertyType === type}
            >
              {propertyTypeLabel(type)}
            </FilterChip>
          ))}
        </div>
      </nav>
      <nav aria-label="אזור" className="min-w-0 lg:flex-1">
        <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">אזור</p>
        <div className="flex gap-2 overflow-x-auto pb-1">
          <FilterChip
            href={feedHref({ propertyType: filters.propertyType, view })}
            current={filters.areaId === null}
          >
            כל האזורים
          </FilterChip>
          {areas.map((area) => (
            <FilterChip
              key={area.id}
              href={feedHref({
                areaId: area.id,
                propertyType: filters.propertyType,
                view,
              })}
              current={filters.areaId === area.id}
            >
              {areaOptionLabel(area)}
            </FilterChip>
          ))}
        </div>
      </nav>
    </div>
  );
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
