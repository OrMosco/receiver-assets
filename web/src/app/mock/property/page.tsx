import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/button";
import { BuildingIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { PropertyVariableInfo } from "@/components/property-variable-info";
import {
  benYehudaAuctionDays,
  benYehudaDocumentSummary,
  benYehudaDownloads,
  benYehudaLastUpdated,
  benYehudaLawyerNote,
  benYehudaUpdates,
  detailsForMode,
  type MockDetailMode,
} from "@/lib/mock-ben-yehuda";
import type { SaleKind } from "@/lib/property-info";

export const metadata: Metadata = {
  title: "בן יהודה 178א",
  description: "תצוגת דמה של פרטי נכס משתנים. הנתונים קבועים בקוד.",
  robots: { index: false, follow: false },
};

export default function MockPropertyPage(props: PageProps<"/mock/property">) {
  return (
    <Suspense fallback={<MockFallback />}>
      <MockPropertyBody searchParams={props.searchParams} />
    </Suspense>
  );
}

async function MockPropertyBody({
  searchParams,
}: {
  searchParams: PageProps<"/mock/property">["searchParams"];
}) {
  const params = await searchParams;
  const saleKind = saleKindFrom(firstParam(params.sale));
  const detailMode = detailModeFrom(firstParam(params.details));
  const detailsExpanded = firstParam(params.expanded) === "1";

  return (
    <>
      <PageHeader
        title="בן יהודה 178א"
        icon={<BuildingIcon />}
        actions={
          <Link href="/" className={`shrink-0 ${buttonClass("secondary", "px-3")}`}>
            חזרה לרשימה
          </Link>
        }
      />
      <article className="mx-auto w-full max-w-300 space-y-4 px-4 py-6 sm:px-6" aria-label="בן יהודה 178א">
        <p className="text-meta text-muted">
          תל אביב-יפו · תצוגת דמה, הנתונים קבועים בקוד ואינם נטענים מהמסד.
        </p>
        <PropertyVariableInfo
          saleKind={saleKind}
          daysToAuction={benYehudaAuctionDays}
          details={detailsForMode(detailMode)}
          detailsExpanded={detailsExpanded}
          lawyerNote={benYehudaLawyerNote}
          summary={benYehudaDocumentSummary}
          documents={benYehudaDownloads}
          lastUpdated={benYehudaLastUpdated}
          updates={benYehudaUpdates}
        />
        <MockViewNav saleKind={saleKind} detailMode={detailMode} />
      </article>
    </>
  );
}

function MockViewNav({
  saleKind,
  detailMode,
}: {
  saleKind: SaleKind;
  detailMode: MockDetailMode;
}) {
  const links = [
    { href: mockHref("regular", detailMode), current: saleKind === "regular", label: "מכר רגיל" },
    { href: mockHref("auction", detailMode), current: saleKind === "auction", label: "מכרז" },
    { href: mockHref(saleKind, "3"), current: detailMode === "3", label: "3 פרטים" },
    { href: mockHref(saleKind, "default"), current: detailMode === "default", label: "פרטי הדמו" },
    { href: mockHref(saleKind, "25"), current: detailMode === "25", label: "25 פרטים" },
  ];
  return (
    <nav aria-label="מצבי תצוגה של הדמו" className="rounded-2xl border border-dashed border-border bg-card p-5">
      <p className="text-meta text-muted">מצבי תצוגה לבדיקה. אינם חלק מנתוני הנכס.</p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.label}>
            <Link
              href={link.href}
              aria-current={link.current ? "page" : undefined}
              className={`inline-flex h-9 items-center rounded-lg border px-3 text-button transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                link.current
                  ? "border-primary bg-primary text-primary-foreground shadow hover:bg-primary-hover"
                  : "border-border bg-surface text-foreground hover:border-primary/40 hover:bg-tint hover:text-title"
              }`}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function mockHref(saleKind: SaleKind, detailMode: MockDetailMode): string {
  const params = new URLSearchParams();
  if (saleKind === "auction") params.set("sale", "auction");
  if (detailMode === "3") params.set("details", "3");
  if (detailMode === "25") {
    params.set("details", "25");
    params.set("expanded", "1");
  }
  const query = params.toString();
  return query ? `/mock/property?${query}` : "/mock/property";
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function saleKindFrom(value: string | undefined): SaleKind {
  return value === "auction" ? "auction" : "regular";
}

function detailModeFrom(value: string | undefined): MockDetailMode {
  if (value === "3" || value === "25") return value;
  return "default";
}

function MockFallback() {
  return (
    <div aria-busy="true">
      <div className="h-16 animate-pulse border-b border-border bg-secondary/60" />
      <p className="sr-only">טוענים את תצוגת הדמו</p>
      <div className="mx-auto max-w-300 space-y-4 px-4 py-6">
        <div className="h-24 animate-pulse rounded-2xl bg-secondary" />
        <div className="h-48 animate-pulse rounded-2xl bg-secondary" />
      </div>
    </div>
  );
}
