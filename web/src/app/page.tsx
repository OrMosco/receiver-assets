import { Suspense } from "react";
import { DesktopFilterBar } from "@/components/desktop-filters";
import { FeedResults } from "@/components/feed-results";
import { FeedViewMemory } from "@/components/feed-view";
import { BuildingIcon } from "@/components/icons";
import { HeroCarousel } from "@/components/hero-carousel";
import { MobileFilters } from "@/components/mobile-filters";
import { PageHeader } from "@/components/page-header";
import { getRepository, readRequestData } from "@/lib/data";
import { filtersFromSearchParams, viewFromSearchParams } from "@/lib/filters";
import { heroContent } from "@/lib/hero";
import { applyActiveFilters, feedFacets } from "@/lib/query";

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
  const { cities, types } = feedFacets(listings);
  const filtered = Boolean(
    filters.areaId || filters.cities.length > 0 || filters.propertyTypes.length > 0 || filters.q,
  );

  return (
    <>
      {filtered ? null : <HeroCarousel content={heroContent(listings)} />}
      <MobileFilters listings={listings} filters={filters} areas={areas} view={view} />
      <DesktopFilterBar cities={cities} types={types} />
      <FeedResults properties={properties} />
    </>
  );
}

function FeedFallback() {
  return (
    <div className="py-4" aria-busy="true">
      <p className="sr-only">טוענים את המכרזים</p>
      <div className="mb-6 h-16 animate-pulse rounded-lg bg-secondary md:hidden" />
      <div className="mb-6 hidden h-24 animate-pulse rounded-lg bg-secondary md:block" />
      <div className="grid grid-cols-1 gap-6 md:hidden">
        <div className="h-105 animate-pulse rounded-2xl bg-secondary" />
      </div>
      <div className="hidden gap-4 md:grid md:grid-cols-2 lg:grid-cols-4 lg:gap-6">
        <div className="aspect-card animate-pulse rounded-2xl bg-secondary" />
        <div className="aspect-card animate-pulse rounded-2xl bg-secondary" />
        <div className="aspect-card hidden animate-pulse rounded-2xl bg-secondary lg:block" />
        <div className="aspect-card hidden animate-pulse rounded-2xl bg-secondary lg:block" />
      </div>
    </div>
  );
}
