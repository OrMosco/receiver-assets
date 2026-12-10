import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowRightIcon, MapPinIcon } from "@/components/icons";
import { AccessSwitcher } from "@/components/mock-property/access-switcher";
import { AuctionPanel, DealsPanel, DocumentsPanel, LegalPanel, LocationPanel, OverviewPanel, PrePurchasePanel } from "@/components/mock-property/panels";
import { PropertyTabs } from "@/components/mock-property/tabs";
import { isPrePurchase, parseAccessMode } from "@/lib/mock-property/locks";
import { buildMockPropertyView, mockDocumentTitle } from "@/lib/mock-property/view";
import { getMockComps, getMockDetails, getMockParcel, getMockProperty } from "@/mocks/property-page";
import { isUuid } from "@/lib/validate";

type Query = { tab?: string | string[]; access?: string | string[] };

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await props.params;
  const property = isUuid(id) ? getMockProperty(id) : undefined;
  if (!property) return { title: "הנכס לא נמצא", robots: { index: false, follow: false } };
  return { title: mockDocumentTitle(property, getMockDetails(id) ?? null), robots: { index: false, follow: false } };
}

export default function MockPropertyPage(props: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  return (
    <Suspense fallback={<MockFallback />}>
      <MockPropertyBody params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function MockPropertyBody(props: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  await connection();
  const { id } = await props.params;
  if (!isUuid(id)) notFound();
  const property = getMockProperty(id);
  if (!property) notFound();
  const query = await props.searchParams;
  const access = parseAccessMode(first(query.access));
  const view = buildMockPropertyView({
    property,
    details: getMockDetails(id) ?? null,
    comps: getMockComps(id),
    parcel: getMockParcel(id) ?? null,
    requestedTab: first(query.tab),
  });

  return (
      <article className="mx-auto w-full max-w-300 space-y-6 px-4 pt-6 pb-12 sm:px-6" data-access={access}>
        <nav aria-label="ניווט">
          <Link
            href="/mock/property"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg text-body-lg font-medium text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            למוק הדף
            <ArrowRightIcon />
          </Link>
        </nav>
        <p className="text-meta text-muted">מוק לדף נכס. אין כאן שמירה ואין רכישה אמיתית.</p>
        <AccessSwitcher id={id} access={access} tab={view.activeTab} />
        {isPrePurchase(access) ? (
          <PrePurchasePanel view={view} />
        ) : (
          <>
        <header className="space-y-3">
          <p>
            <span className="inline-flex h-6 items-center rounded-full bg-tint px-2.5 text-badge text-title">{view.badge}</span>
          </p>
          <h1 className="text-balance text-display tracking-tight text-title">{view.headingMain}</h1>
          {view.headingNote ? <p className="text-meta text-muted">{view.headingNote}</p> : null}
          {view.address ? (
            <p className="flex items-start gap-2 text-meta leading-6 text-muted">
              <MapPinIcon className="mt-1 h-4 w-4 shrink-0 text-primary" />
              <span>{view.address}</span>
            </p>
          ) : null}
        </header>
        <PropertyTabs id={id} access={access} tabs={view.tabs} active={view.activeTab}>
          {view.activeTab === "overview" ? <OverviewPanel view={view} /> : null}
          {view.activeTab === "legal" ? <LegalPanel view={view} /> : null}
          {view.activeTab === "location" ? <LocationPanel view={view} /> : null}
          {view.activeTab === "deals" ? <DealsPanel view={view} /> : null}
          {view.activeTab === "auction" ? <AuctionPanel view={view} /> : null}
          {view.activeTab === "documents" ? <DocumentsPanel view={view} /> : null}
        </PropertyTabs>
          </>
        )}
      </article>
  );
}

function MockFallback() {
  return (
    <div aria-busy="true">
      <p className="sr-only">טוענים את המוק</p>
      <div className="mx-auto max-w-300 space-y-4 px-4 py-6">
        <div className="h-6 w-40 animate-pulse rounded-lg bg-secondary" />
        <div className="h-24 animate-pulse rounded-2xl bg-secondary" />
        <div className="h-48 animate-pulse rounded-2xl bg-secondary" />
      </div>
    </div>
  );
}
