import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cardClass, chipClass } from "@/components/ui";
import { formatBytes, isImageMime } from "@/lib/files";
import { formatDate, formatDateTime, sourceTypeLabels } from "@/lib/labels";
import { getSource } from "@/lib/sources";
import { ArchiveForm } from "./archive-form";
import { LinksPanel } from "./links-panel";
import { MetadataForm } from "./metadata-form";

export const metadata: Metadata = { title: "מודעה" };

export default async function SourcePage(props: PageProps<"/sources/[id]">) {
  const { id } = await props.params;
  const result = await getSource(id);
  if (!result) notFound();
  const { source, fileUrl, links } = result;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/" className="text-body text-muted hover:text-foreground">
          → מודעות
        </Link>
        <h1 className="w-full text-h1 text-title">
          {source.publication_name ?? "ללא שם מקור"}
          {source.page ? ` · עמ׳ ${source.page}` : ""}
        </h1>
        <span className={chipClass}>{sourceTypeLabels[source.source_type]}</span>
        <span className="text-meta text-muted">
          פורסם {formatDate(source.published_on)} · הועלה {formatDateTime(source.created_at)}
        </span>
        {source.is_archived ? (
          <span className={`${chipClass} text-destructive`}>בארכיון: {source.archive_reason}</span>
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <section className={`${cardClass} overflow-hidden lg:col-span-3`} aria-label="המודעה">
          <SourceViewer
            fileUrl={fileUrl}
            mime={source.mime_type}
            externalUrl={source.external_url}
            rawText={source.raw_text}
          />
          {source.storage_path ? (
            <p className="border-t border-border px-3 py-2 text-meta text-muted" dir="ltr">
              {source.mime_type} · {formatBytes(source.byte_size)} · sha256 {source.sha256?.slice(0, 12)}…
            </p>
          ) : null}
        </section>

        <div className="space-y-5 lg:col-span-2">
          <LinksPanel sourceId={source.id} links={links} archived={source.is_archived} />
          <MetadataForm source={source} />
          {source.is_archived ? null : <ArchiveForm id={source.id} />}
        </div>
      </div>
    </div>
  );
}

function SourceViewer({
  fileUrl,
  mime,
  externalUrl,
  rawText,
}: {
  fileUrl: string | null;
  mime: string | null;
  externalUrl: string | null;
  rawText: string | null;
}) {
  return (
    <div className="space-y-3">
      {fileUrl && isImageMime(mime) ? (
        <a href={fileUrl} target="_blank" rel="noreferrer" title="פתיחה בגודל מלא">
          {/* Signed URL from the private bucket, valid for 10 minutes. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fileUrl} alt="המודעה המקורית" className="w-full bg-secondary" />
        </a>
      ) : null}
      {fileUrl && mime === "application/pdf" ? (
        <object data={fileUrl} type="application/pdf" className="h-screen w-full">
          <p className="p-4 text-body">
            <a href={fileUrl} target="_blank" rel="noreferrer" className="text-primary underline">
              פתיחת ה-PDF
            </a>
          </p>
        </object>
      ) : null}
      {fileUrl && mime === "image/heic" ? (
        <p className="p-4 text-body">
          הדפדפן לא מציג HEIC.{" "}
          <a href={fileUrl} target="_blank" rel="noreferrer" className="text-primary underline">
            הורדת הקובץ
          </a>
        </p>
      ) : null}
      {externalUrl ? (
        <p className="px-4 pt-3 text-body">
          <a href={externalUrl} target="_blank" rel="noreferrer" className="break-all text-primary underline" dir="ltr">
            {externalUrl}
          </a>
        </p>
      ) : null}
      {rawText ? <p className="whitespace-pre-wrap px-4 pb-4 text-body">{rawText}</p> : null}
    </div>
  );
}
