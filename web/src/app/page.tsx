import Link from "next/link";
import { Suspense } from "react";
import { PropertyCard } from "@/components/property-card";
import { getRepository, readRequestData } from "@/lib/data";
import { filtersFromSearchParams } from "@/lib/filters";
import { activeCountLabel, areaOptionLabel, propertyTypeLabel } from "@/lib/labels";
import type { PropertyFilters } from "@/lib/query";
import { propertyTypes, type Area } from "@/lib/types";

export default function HomePage(props: PageProps<"/">) {
  return (
    <>
      <h1 className="font-serif text-3xl text-ink">מכרזים פעילים</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        נכסים שפורסמו למכירה על ידי כונסי נכסים. הרשימה מציגה רק מכרזים פעילים, לפי מועד
        המכרז הקרוב.
      </p>
      <Suspense fallback={<FeedFallback />}>
        <PropertyFeed searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function PropertyFeed({
  searchParams,
}: {
  searchParams: PageProps<"/">["searchParams"];
}) {
  const filters = filtersFromSearchParams(await searchParams);
  const { areas, properties } = await readRequestData(async () => {
    const repository = getRepository();
    const [areaList, listings] = await Promise.all([
      repository.listAreas(),
      repository.listActiveProperties(filters),
    ]);
    return { areas: areaList, properties: listings };
  });
  const filtered = Boolean(filters.areaId || filters.propertyType);

  return (
    <>
      <FilterForm areas={areas} filters={filters} />
      <p className="mt-5 text-sm text-muted">{activeCountLabel(properties.length)}</p>
      {properties.length === 0 ? (
        <EmptyFeed filtered={filtered} />
      ) : (
        <ul className="mt-3 space-y-3">
          {properties.map((property) => (
            <li key={property.id}>
              <PropertyCard property={property} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function FilterForm({ areas, filters }: { areas: Area[]; filters: PropertyFilters }) {
  return (
    <form
      key={`${filters.areaId ?? ""}:${filters.propertyType ?? ""}`}
      action="/"
      method="get"
      className="mt-5 space-y-3 rounded-xl border border-line bg-card p-4"
    >
      <div>
        <label htmlFor="area" className="block text-sm font-medium">
          אזור
        </label>
        <select
          id="area"
          name="area"
          defaultValue={filters.areaId ?? ""}
          className="mt-2 h-12 w-full rounded-lg border border-line bg-paper px-3 text-base"
        >
          <option value="">כל האזורים</option>
          {areas.map((area) => (
            <option key={area.id} value={area.id}>
              {areaOptionLabel(area)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="type" className="block text-sm font-medium">
          סוג נכס
        </label>
        <select
          id="type"
          name="type"
          defaultValue={filters.propertyType ?? ""}
          className="mt-2 h-12 w-full rounded-lg border border-line bg-paper px-3 text-base"
        >
          <option value="">כל הסוגים</option>
          {propertyTypes.map((type) => (
            <option key={type} value={type}>
              {propertyTypeLabel(type)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          className="inline-flex h-12 flex-1 items-center justify-center rounded-lg bg-pine text-base font-medium text-white"
        >
          הצגת תוצאות
        </button>
        {filters.areaId || filters.propertyType ? (
          <Link href="/" className="text-sm font-medium text-pine">
            ניקוי
          </Link>
        ) : null}
      </div>
    </form>
  );
}

function EmptyFeed({ filtered }: { filtered: boolean }) {
  return (
    <div className="mt-3 rounded-xl border border-dashed border-line bg-card px-4 py-10 text-center">
      <p className="font-serif text-xl">אין מכרזים פעילים</p>
      <p className="mt-2 text-sm leading-6 text-muted">
        {filtered
          ? "אין נכסים פעילים התואמים את הסינון."
          : "אין כרגע מכרזים פעילים. אפשר להירשם להתראות ולקבל עדכון כשמכרז חדש יפורסם."}
      </p>
      <Link
        href={filtered ? "/" : "/alerts"}
        className="mt-4 inline-flex h-11 items-center justify-center rounded-lg border border-pine px-4 text-sm font-medium text-pine"
      >
        {filtered ? "ניקוי סינון" : "הרשמה להתראות"}
      </Link>
    </div>
  );
}

function FeedFallback() {
  return (
    <div className="mt-5 space-y-3" aria-busy="true">
      <p className="sr-only">טוענים את המכרזים</p>
      <div className="h-36 animate-pulse rounded-xl bg-line" />
      <div className="h-44 animate-pulse rounded-xl bg-line" />
    </div>
  );
}
