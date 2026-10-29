import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buttonClass } from "@/components/button";
import { BuildingIcon } from "@/components/icons";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import { MockDetailMap } from "@/components/map/map-clients";
import { PageHeader } from "@/components/page-header";
import { readRequestData } from "@/lib/data";
import { formatShekel, formatSqm } from "@/lib/format";
import { mockMapListing, mockMapTitle, saleKindLabel } from "@/lib/map/listings";
import { mapboxPublicToken } from "@/lib/map/token";
import { propertyTypeLabel } from "@/lib/labels";

export async function generateMetadata(props: PageProps<"/mock/map/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const title = mockMapTitle(id);
  if (!title) return { title: "הנכס לא נמצא" };
  return { title };
}

export default function MockMapPropertyPage(props: PageProps<"/mock/map/[id]">) {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader title="נכס על המפה" icon={<BuildingIcon />} />
          <p className="sr-only">טוען את הנכס</p>
        </>
      }
    >
      <MockPropertyDetail params={props.params} />
    </Suspense>
  );
}

async function MockPropertyDetail({ params }: { params: PageProps<"/mock/map/[id]">["params"] }) {
  const { id } = await params;
  const listing = await readRequestData(async () => mockMapListing(id, new Date()));
  if (!listing) notFound();
  const token = mapboxPublicToken();
  const title = listing.name ?? listing.address;
  const facts = [
    propertyTypeLabel(listing.property_type),
    listing.size_sqm ? formatSqm(listing.size_sqm) : null,
    listing.law_firm,
  ].filter((fact): fact is string => Boolean(fact));

  return (
    <>
      <PageHeader
        title={title}
        icon={<BuildingIcon />}
        actions={
          <Link href="/mock/map" className={`shrink-0 ${buttonClass("secondary", "px-3")}`}>
            חזרה למפה
          </Link>
        }
      />
      <article className="mx-auto w-full max-w-300 space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-6 items-center rounded-full bg-tint px-2.5 text-badge text-title">
            {saleKindLabel(listing.sale_kind)}
          </span>
          <span className="inline-flex h-6 items-center rounded-lg border border-border bg-secondary px-2.5 text-chip text-muted">
            {propertyTypeLabel(listing.property_type)}
          </span>
        </div>
        <p className="text-body text-muted">{listing.address}</p>
        {listing.min_price !== null ? (
          <p className="text-h2 text-foreground">{formatShekel(listing.min_price)}</p>
        ) : (
          <p className="text-body text-muted">לא פורסם מחיר מינימום</p>
        )}
        <p className="text-meta text-muted">{facts.join(" · ")}</p>
        <section aria-labelledby="location-heading">
          <h2 id="location-heading" className="text-h3 text-title">
            מיקום
          </h2>
          <div className="mt-3 overflow-hidden rounded-2xl border border-border">
            {token ? (
              <MockDetailMap token={token} listing={listing} />
            ) : (
              <MapPlaceholder layout="mini" reason="missing-token" />
            )}
          </div>
        </section>
      </article>
    </>
  );
}
