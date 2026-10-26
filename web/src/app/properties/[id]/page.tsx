import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PropertyArticle } from "@/components/property-article";
import { getRepository, readRequestData } from "@/lib/data";
import { isUuid } from "@/lib/validate";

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
  const property = await readRequestData(() => getRepository().getActiveProperty(id));
  if (!property) notFound();
  return <PropertyArticle property={property} />;
}

function DetailFallback() {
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
