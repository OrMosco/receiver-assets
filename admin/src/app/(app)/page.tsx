import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass, cardClass, chipClass, inputClass } from "@/components/ui";
import { formatDate, sourceTypeLabels, sourceTypes } from "@/lib/labels";
import { listSources, parseFilters, type SourceFilters } from "@/lib/sources";

export const metadata: Metadata = { title: "מודעות" };

const views: { value: SourceFilters["view"]; label: string }[] = [
  { value: "open", label: "הכול" },
  { value: "unlinked", label: "לא מקושרות לנכס" },
  { value: "archived", label: "בארכיון" },
];

function viewHref(filters: SourceFilters, view: SourceFilters["view"]): string {
  const params = new URLSearchParams();
  if (filters.query) params.set("q", filters.query);
  if (filters.type) params.set("type", filters.type);
  if (view !== "open") params.set("view", view);
  const search = params.toString();
  return search ? `/?${search}` : "/";
}

export default async function SourcesPage(props: PageProps<"/">) {
  const filters = parseFilters(await props.searchParams);
  const sources = await listSources(filters);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-h1 text-title">מודעות מקוריות</h1>
        <span className="text-meta text-muted">{sources.length} מוצגות</span>
        <Link href="/sources/new" className={`${buttonClass.primary} ms-auto`}>
          העלאת מודעה
        </Link>
      </div>

      <form className="flex flex-wrap items-end gap-2" role="search">
        {filters.view !== "open" ? <input type="hidden" name="view" value={filters.view} /> : null}
        <input
          name="q"
          defaultValue={filters.query}
          placeholder="חיפוש בשם עיתון, עמוד, טקסט או הערה"
          className={`${inputClass} max-w-sm`}
        />
        <select name="type" defaultValue={filters.type ?? ""} className={`${inputClass} w-auto`}>
          <option value="">כל המקורות</option>
          {sourceTypes.map((type) => (
            <option key={type} value={type}>
              {sourceTypeLabels[type]}
            </option>
          ))}
        </select>
        <button type="submit" className={buttonClass.secondary}>
          סינון
        </button>
      </form>

      <nav className="flex gap-1 border-b border-border" aria-label="תצוגה">
        {views.map((view) => {
          const active = view.value === filters.view;
          return (
            <Link
              key={view.value}
              href={viewHref(filters, view.value)}
              aria-current={active ? "page" : undefined}
              className={`-mb-px border-b-2 px-3 py-2 text-body ${
                active ? "border-primary text-primary" : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              {view.label}
            </Link>
          );
        })}
      </nav>

      {sources.length === 0 ? (
        <div className={`${cardClass} p-8 text-center`}>
          <p className="text-h3 text-title">אין מודעות להצגה</p>
          <p className="mt-1 text-body text-muted">מודעה חדשה נכנסת דרך &quot;העלאת מודעה&quot;.</p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sources.map((source) => (
            <li key={source.id}>
              <Link href={`/sources/${source.id}`} className={`${cardClass} block overflow-hidden hover:border-primary`}>
                <div className="flex h-40 items-center justify-center bg-secondary">
                  {source.thumbnail_url ? (
                    // Signed URL from a private bucket. next/image would need the host in config and a proxy.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={source.thumbnail_url} alt="" className="h-full w-full object-cover object-top" />
                  ) : (
                    <span className="text-h3 text-muted">
                      {source.mime_type === "application/pdf"
                        ? "PDF"
                        : source.storage_path
                          ? "HEIC"
                          : source.external_url
                            ? "קישור"
                            : "טקסט"}
                    </span>
                  )}
                </div>
                <div className="space-y-1 p-3">
                  <div className="flex items-center gap-2">
                    <span className={chipClass}>{sourceTypeLabels[source.source_type]}</span>
                    <span
                      className={`${chipClass} ${source.linked_properties === 0 ? "bg-tint text-title" : ""}`}
                    >
                      {source.linked_properties === 0 ? "לא מקושרת" : `${source.linked_properties} נכסים`}
                    </span>
                  </div>
                  <p className="text-type-title">
                    {source.publication_name ?? "ללא שם מקור"}
                    {source.page ? <span className="text-body text-muted"> · עמ׳ {source.page}</span> : null}
                  </p>
                  <p className="text-meta text-muted">פורסם {formatDate(source.published_on)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
