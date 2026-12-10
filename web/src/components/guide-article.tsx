import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import type { ReceiverGuide } from "@/lib/receiver-notice-guide";

export function guideMetadata(guide: ReceiverGuide): Metadata {
  return {
    title: guide.title,
    description: guide.description,
    openGraph: { type: "article", title: guide.title, description: guide.description },
  };
}

export function GuideArticle({ guide, cover }: { guide: ReceiverGuide; cover: StaticImageData }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 md:py-10">
      <Link href="/" className="inline-flex items-center gap-2 text-button text-primary underline-offset-4 hover:underline">
        <span aria-hidden>→</span> חזרה ללוח הנכסים
      </Link>
      <article className="mt-5">
        <header>
          <p className="mb-2 text-badge text-primary">{guide.kicker} · {guide.readingMinutes} דקות קריאה</p>
          <h1 className="text-display text-title">{guide.title}</h1>
          <p className="mt-3 text-body-lg">{guide.description}</p>
          <figure className="mt-6">
            <Image
              src={cover}
              alt={guide.coverAlt}
              sizes="(min-width: 48rem) 720px, 100vw"
              className="aspect-photo h-auto w-full rounded-2xl object-cover"
            />
            <figcaption className="mt-2 text-meta text-muted">תמונת אילוסטרציה</figcaption>
          </figure>
        </header>
        <div className="mt-7 space-y-6">
          {guide.sections.map(([title, body], index) => (
            <section key={title} aria-labelledby={`notice-step-${index + 1}`}>
              <h2 id={`notice-step-${index + 1}`} className="text-h2 text-title">
                {index + 1}. {title}
              </h2>
              <p className="mt-2 leading-relaxed">{body}</p>
            </section>
          ))}
          <aside className="rounded-2xl border border-border bg-secondary p-4 leading-relaxed sm:p-5">
            {guide.takeaway}
          </aside>
          <section aria-labelledby="notice-resources">
            <h2 id="notice-resources" className="text-h2 text-title">כלים לבדיקה עצמאית</h2>
            <ul className="mt-2 space-y-2 text-primary">
              {guide.resources.map(([title, href]) => (
                <li key={href}><a className="underline underline-offset-4" href={href}>{title}</a></li>
              ))}
            </ul>
          </section>
          <p className="text-body">
            לקריאה נוספת: <Link className="text-primary underline underline-offset-4" href={guide.related.href}>{guide.related.title}</Link>
          </p>
          <p className="border-t border-border pt-4 text-meta text-muted">{guide.disclaimer}</p>
        </div>
      </article>
    </div>
  );
}
