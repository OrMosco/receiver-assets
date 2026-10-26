import type { Metadata } from "next";
import { Suspense } from "react";
import { PropertyArticle } from "@/components/property-article";
import { benYehudaExtraInfo, benYehudaProperty, otherExtraInfo } from "@/lib/mock-property-extra-info";

export const metadata: Metadata = {
  title: "בן יהודה 178א",
  description: "תצוגת דמה של פרטי נכס עם מקטעי מידע גנריים. הנתונים קבועים בקוד.",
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
  const data = firstParam(params.data);
  const extraInfo = data === "none" ? undefined : data === "other" ? otherExtraInfo : benYehudaExtraInfo;
  return <PropertyArticle property={benYehudaProperty} extraInfo={extraInfo} />;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function MockFallback() {
  return (
    <div aria-busy="true">
      <div className="h-16 animate-pulse border-b border-border bg-secondary/60" />
      <p className="sr-only">טוענים את פרטי המכרז</p>
      <div className="mx-auto max-w-300 space-y-4 px-4 py-6">
        <div className="h-24 animate-pulse rounded-2xl bg-secondary" />
        <div className="h-48 animate-pulse rounded-2xl bg-secondary" />
      </div>
    </div>
  );
}
