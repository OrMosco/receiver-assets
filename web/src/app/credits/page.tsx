import type { Metadata } from "next";
import { MapPinIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { cityImageCredits } from "@/lib/city-images";

export const metadata: Metadata = {
  title: "קרדיט לתמונות",
  description: "מקורות תמונות הערים בכרטיסי הנכסים, לפי רישיון Creative Commons.",
};

const linkClass =
  "rounded-lg text-title underline decoration-border underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function CreditsPage() {
  const credits = cityImageCredits();
  return (
    <>
      <PageHeader title="קרדיט לתמונות" icon={<MapPinIcon className="h-5 w-5" />} />
      <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6">
        <p className="mb-5 text-body leading-6 text-muted">
          תמונות הערים בכרטיסי הנכסים לקוחות מוויקישיתוף. עיר בלי תמונה נשארת עם האיור על הרקע.
        </p>
        <ul className="space-y-4">
          {credits.map((credit) => (
            <li key={credit.city} className="rounded-2xl border border-border bg-card p-4">
              <h2 className="text-h3 text-foreground">{credit.city}</h2>
              <p className="mt-1 text-body leading-6 text-muted">צילום: {credit.author}</p>
              <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-body leading-6">
                <a href={credit.licenseUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  {credit.license}
                </a>
                <a href={credit.sourceUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  דף הקובץ
                </a>
              </p>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
