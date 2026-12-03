import { Suspense } from "react";
import { DesktopFilterBar } from "@/components/desktop-filters";
import { ChatBannerButton, DesktopHomeBanner } from "@/components/desktop-home-banner";
import { FeedActionPill } from "@/components/feed-action-pill";
import { FeedResults } from "@/components/feed-results";
import { FeedViewMemory } from "@/components/feed-view";
import { HeroCarousel } from "@/components/hero-carousel";
import { MobileFilters } from "@/components/mobile-filters";
import { getRepository, readRequestData } from "@/lib/data";
import { filtersFromSearchParams, hasFeedFilters, viewFromSearchParams } from "@/lib/filters";
import { nearestDeadlineListings } from "@/lib/hero";
import { applyActiveFilters, feedFacets } from "@/lib/query";
import { siteChatEnabled } from "@/lib/site-chat/config";

export default function HomePage(props: PageProps<"/">) {
  const chatHref = siteChatEnabled() ? "/chat" : undefined;
  return (
    <>
      <DesktopHomeBanner chatHref={chatHref} />
      <div className="mx-auto w-full max-w-350 px-4 pt-2 sm:px-6 md:pt-0">
        {chatHref && (
          <div className="flex justify-center pb-2 pt-1 md:hidden">
            <ChatBannerButton href={chatHref} />
          </div>
        )}
        <Suspense fallback={null}>
          <FeedViewMemory />
        </Suspense>
        <Suspense fallback={<FeedFallback />}>
          <PropertyFeed searchParams={props.searchParams} />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <FeedActionPill />
      </Suspense>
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
  const filtered = hasFeedFilters(filters);

  return (
    <>
      {filtered ? null : <HeroCarousel nearest={nearestDeadlineListings(listings)} />}
      <MobileFilters listings={listings} filters={filters} areas={areas} view={view} />
      <DesktopFilterBar cities={cities} types={types} />
      <FeedResults properties={properties} />
    </>
  );
}

function FeedFallback() {
  return (
    <div className="py-4" aria-busy="true">
      <p className="sr-only">טוענים את הנכסים</p>
      <div className="mb-6 h-16 animate-pulse rounded-lg bg-secondary md:hidden" />
      <div className="mb-6 hidden h-24 animate-pulse rounded-lg bg-secondary md:block" />
      <div className="grid grid-cols-1 gap-6 pb-feed-pill md:hidden">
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
