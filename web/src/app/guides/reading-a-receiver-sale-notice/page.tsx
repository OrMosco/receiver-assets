import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import cover from "@/assets/receiver-newspaper-guide.webp";
import { receiverNoticeGuide as guide } from "@/lib/receiver-notice-guide";

export const metadata: Metadata = {
  title: guide.title,
  description: guide.description,
  openGraph: { type: "article", title: guide.title, description: guide.description },
};

export default function ReadingAReceiverSaleNoticePage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 md:py-10">
      <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-primary underline-offset-4 hover:underline">
        <span aria-hidden>→</span> חזרה ללוח הנכסים
      </Link>
      <article className="mt-5">
        <header>
          <p className="mb-2 text-sm font-bold text-primary">{guide.kicker} · 3 דקות קריאה</p>
          <h1 className="text-3xl leading-tight font-bold text-title sm:text-5xl">{guide.title}</h1>
          <p className="mt-3 text-lg leading-relaxed">{guide.description}</p>
          <figure className="mt-6">
            <Image
              src={cover}
              alt="עיתון מקופל ומפתחות על אדן אבן מול בניין מגורים"
              sizes="(min-width: 48rem) 720px, 100vw"
              className="aspect-[3/2] h-auto w-full rounded-2xl object-cover"
            />
            <figcaption className="mt-2 text-sm text-muted-foreground">תמונת אילוסטרציה</figcaption>
          </figure>
        </header>
        <div className="mt-7 space-y-6">
          {guide.sections.map(([title, body], index) => (
            <section key={title} aria-labelledby={`notice-step-${index + 1}`}>
              <h2 id={`notice-step-${index + 1}`} className="text-xl leading-snug font-bold text-title">
                {index + 1}. {title}
              </h2>
              <p className="mt-2 leading-relaxed">{body}</p>
            </section>
          ))}
          <aside className="rounded-2xl border border-border bg-secondary p-4 leading-relaxed sm:p-5">
            {guide.takeaway}
          </aside>
          <section aria-labelledby="notice-resources">
            <h2 id="notice-resources" className="text-xl font-bold text-title">כלים לבדיקה עצמאית</h2>
            <ul className="mt-2 space-y-2 text-primary">
              <li><a className="underline underline-offset-4" href="https://www.gov.il/he/service/land_registration_extract">הפקת נסח טאבו</a></li>
              <li><a className="underline underline-offset-4" href="https://www.gov.il/he/service/real_estate_information">מאגר עסקאות נדל״ן של רשות המסים</a></li>
            </ul>
          </section>
          <p className="border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground">{guide.disclaimer}</p>
        </div>
      </article>
    </div>
  );
}
