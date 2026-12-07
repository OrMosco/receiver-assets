import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppraisalSheetSections, ExtrasCard, LegalCard } from "@/components/appraisal-facts";
import { AuctionCountdownBadge } from "@/components/days-left-badge";
import { ArrowRightIcon } from "@/components/icons";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import { PropertyDetailMap } from "@/components/map/map-clients";
import { CityHeroPhoto } from "@/components/city-hero-photo";
import {
  AuctionCard,
  DocumentsCard,
  MobileActionBar,
  PriceCard,
  PricesCard,
  SimilarListingsSection,
} from "@/components/property-detail-cards";
import { PropertyChatCta } from "@/components/chat/property-chat-cta";
import { siteChatEnabled } from "@/lib/site-chat/config";
import { PropertyGallery } from "@/components/property-gallery";
import { PropertyMedia } from "@/components/property-media";
import { SaveHeart } from "@/components/save-heart";
import { getRepository, readRequestData } from "@/lib/data";
import { locatedPoint } from "@/lib/map/listings";
import { mapboxPublicToken } from "@/lib/map/token";
import { cityImage } from "@/lib/city-images";
import type { PropertyDetail, PropertyListItem, Repository } from "@/lib/data/repository";
import type { AppraisalFacts } from "@/lib/appraisal";
import type { PropertyPhoto } from "@/lib/types";
import { formatDate, formatShekel, formatShortDateTime, safeHttpUrl } from "@/lib/format";
import {
  documentChips,
  headlineStats,
  parcelLine,
  publishedLabel,
  similarListings,
  type PublicDocument,
} from "@/lib/property-detail";
import { isUuid } from "@/lib/validate";
import { PropertyViewBeacon } from "@/components/analytics";

export async function generateMetadata(props: PageProps<"/properties/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  if (!isUuid(id)) return { title: "הנכס לא נמצא" };
  const property = await readRequestData(() => getRepository().getActiveProperty(id));
  if (!property) return { title: "הנכס לא נמצא" };
  return { title: property.name ?? property.address };
}

export default function PropertyPage(props: PageProps<"/properties/[id]">) {
  return (
    <Suspense fallback={<DetailFallback />}>
      <PropertyDetailView params={props.params} />
    </Suspense>
  );
}

async function PropertyDetailView({ params }: { params: PageProps<"/properties/[id]">["params"] }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [property, photos, facts, documents, listings] = await readRequestData(() => {
    const repository = getRepository();
    return Promise.all([
      repository.getActiveProperty(id),
      photosOrEmpty(repository, id),
      factsOrNull(repository, id),
      documentsOrEmpty(repository, id),
      listingsOrEmpty(repository),
    ]);
  });
  if (!property) notFound();
  return (
    <PropertyArticle
      property={property}
      photos={photos}
      facts={facts}
      documents={documents}
      similar={similarListings(listings, property)}
    />
  );
}

/** The gallery is an extra. A failed photo query falls back to the single image. */
async function photosOrEmpty(repository: Repository, propertyId: string): Promise<PropertyPhoto[]> {
  try {
    return await repository.listPropertyPhotos(propertyId);
  } catch (error) {
    console.error("[receiver-properties] property photos", error);
    return [];
  }
}

/** Appraisal facts are an extra too. A failed query reads as "no data yet". */
async function factsOrNull(repository: Repository, propertyId: string): Promise<AppraisalFacts | null> {
  try {
    return await repository.getAppraisalFacts(propertyId);
  } catch (error) {
    console.error("[receiver-properties] appraisal facts", error);
    return null;
  }
}

async function documentsOrEmpty(repository: Repository, propertyId: string): Promise<PublicDocument[]> {
  try {
    return await repository.listPropertyDocuments(propertyId);
  } catch (error) {
    console.error("[receiver-properties] property documents", error);
    return [];
  }
}

/** Similar listings are an extra. A failed feed query shows the alert tile alone. */
async function listingsOrEmpty(repository: Repository): Promise<PropertyListItem[]> {
  try {
    return await repository.listActiveProperties({ areaId: null, cities: [], propertyTypes: [] });
  } catch (error) {
    console.error("[receiver-properties] similar listings", error);
    return [];
  }
}

function PropertyArticle({
  property,
  photos,
  facts,
  documents,
  similar,
}: {
  property: PropertyDetail;
  photos: PropertyPhoto[];
  facts: AppraisalFacts | null;
  documents: PublicDocument[];
  similar: PropertyListItem[];
}) {
  const title = property.name ?? property.address;
  const point = locatedPoint(property);
  const token = mapboxPublicToken();
  const showCityPhoto = !property.image_url && cityImage(property.city) !== null;
  const stats = headlineStats(property, facts);
  const parcel = parcelLine(property.gush, property.helka, property.sub_helka);
  const chips = documentChips(documents, safeHttpUrl(property.document_url));
  const planning = facts?.extras.find((extra) => extra.group === "planning") ?? null;

  return (
    <>
      <PropertyViewBeacon propertyId={property.id} />
      <article className="mx-auto w-full max-w-300 space-y-6 px-4 pt-6 pb-feed-pill sm:px-6 md:pb-12">
        <nav aria-label="ניווט">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg text-body-lg font-medium text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            לרשימת הנכסים
            <ArrowRightIcon />
          </Link>
        </nav>
        {photos.length > 0 ? (
          <PropertyGallery
            photos={photos}
            title={title}
            propertyId={property.id}
            badge={<AuctionCountdownBadge days={property.days_to_auction} />}
          />
        ) : (
          <>
            <div className="relative overflow-hidden rounded-2xl bg-tint">
              <div className="relative h-56 w-full sm:h-80 md:h-112">
                {showCityPhoto ? (
                  <CityHeroPhoto city={property.city} />
                ) : (
                  <PropertyMedia
                    imageUrl={property.image_url}
                    illustrative={property.image_is_illustrative}
                    propertyType={property.property_type}
                    alt={title}
                    variant="hero"
                  />
                )}
              </div>
              <div className="pointer-events-none absolute top-4 z-20 ltr:left-4 rtl:right-4">
                <AuctionCountdownBadge days={property.days_to_auction} />
              </div>
              <SaveHeart id={property.id} />
            </div>
            {property.image_url && property.image_captured_at ? (
              <p className="text-caption text-muted">צולם ב-{formatDate(property.image_captured_at)}</p>
            ) : null}
          </>
        )}

        <div className="flex flex-wrap items-start gap-6">
          <div className="min-w-0 flex-999 basis-120 space-y-6">
            {/* Property sheet: same language as the feed product card. */}
            <section className="space-y-5 rounded-2xl bg-card p-5 shadow-lg sm:p-6" aria-labelledby="property-heading">
              <div>
                <p className="mb-3">
                  <span className="inline-flex h-6 items-center rounded-full bg-tint px-2.5 text-badge text-title">
                    מכירה בכינוס נכסים
                  </span>
                </p>
                <h1 id="property-heading" className="text-display tracking-tight text-foreground">
                  {title}
                </h1>
                <p className="mt-1 text-meta leading-6 text-muted">{property.address}</p>
                <dl className="mt-5 flex flex-wrap gap-y-3">
                  {stats.map((stat, index) => (
                    <div
                      key={stat.label}
                      className={`flex flex-col gap-0.5 px-4 first:ps-0 sm:px-6 ${index > 0 ? "border-s border-border" : ""}`}
                    >
                      <dt className="order-last text-meta text-muted">{stat.label}</dt>
                      <dd className="text-h1 tabular-nums text-title">
                        {stat.value}
                        {stat.suffix ? <span className="text-meta font-medium text-muted">{stat.suffix}</span> : null}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4">
                  <span className="inline-flex items-center rounded-full border border-border px-3 py-1 text-chip text-foreground">
                    {property.min_price !== null
                      ? `מחיר מינימום ${formatShekel(property.min_price)}`
                      : "לא פורסם מחיר מינימום"}
                  </span>
                </p>
                <div className="mt-3 text-body leading-6 text-muted">
                  <p>
                    {property.auction_at ? `המכרז ב-${formatShortDateTime(property.auction_at)}` : "טרם נקבע מועד מכרז"}
                  </p>
                  {parcel ? <p>{parcel}</p> : null}
                  <p>כונס הנכסים: {property.law_firm}</p>
                </div>
              </div>
              <AppraisalSheetSections facts={facts} />
              <p className="border-t border-border pt-5 text-meta text-muted">{publishedLabel(property.scanned_at)}</p>
            </section>

            {siteChatEnabled() && <PropertyChatCta propertyId={property.id} title={property.name ?? property.address} />}
            <LegalCard facts={facts} />
            <AuctionCard property={property} />
            <DocumentsCard chips={chips} propertyId={property.id} />
            <PricesCard property={property} />
            <ExtrasCard facts={facts} />

            {point || planning ? (
              <section className="overflow-hidden rounded-2xl bg-card shadow-lg" aria-labelledby="location-heading">
                <h2 id="location-heading" className="px-5 pt-5 text-h2 text-foreground sm:px-6">
                  מיקום
                </h2>
                {point ? (
                  <div className="mt-3">
                    {token ? (
                      <PropertyDetailMap token={token} listing={point} />
                    ) : (
                      <MapPlaceholder layout="mini" reason="missing-token" />
                    )}
                  </div>
                ) : null}
                <div className="space-y-2 px-5 pt-4 pb-5 sm:px-6">
                  {point && parcel ? <p className="text-meta text-muted">מיקום לפי מרכז החלקה · {parcel}</p> : null}
                  {planning ? (
                    <p className="text-meta text-muted">
                      <span className="font-medium text-foreground">פוטנציאל: </span>
                      {planning.value}
                    </p>
                  ) : null}
                </div>
              </section>
            ) : null}
          </div>

          <aside className="order-first w-full min-w-0 flex-1 basis-80 space-y-4 lg:sticky lg:top-24 lg:order-none lg:min-w-90 lg:max-w-95" aria-label="פעולות ויצירת קשר">
            <PriceCard property={property} />
          </aside>
        </div>

        <SimilarListingsSection city={property.city} listings={similar} />

        <p className="border-t border-border pt-4 text-caption leading-5 text-muted">
          נסרק ב-{formatDate(property.scanned_at)}. לפני הגשת הצעה יש לעיין
          במסמכי המכרז המלאים.
        </p>
      </article>
      <MobileActionBar />
    </>
  );
}

function DetailFallback() {
  return (
    <div aria-busy="true">
      <p className="sr-only">טוענים את פרטי המכרז</p>
      <div className="mx-auto max-w-300 space-y-4 px-4 py-6">
        <div className="h-6 w-40 animate-pulse rounded-lg bg-secondary" />
        <div className="h-24 animate-pulse rounded-2xl bg-secondary" />
        <div className="h-48 animate-pulse rounded-2xl bg-secondary" />
      </div>
    </div>
  );
}
