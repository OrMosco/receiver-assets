import type { Metadata } from "next";
import Link from "next/link";
import { DEMO_LISTING_IDS } from "@/mocks/property-page";

export const metadata: Metadata = {
  title: "מוק דף נכס",
  robots: { index: false, follow: false },
};

const demos = [
  {
    id: DEMO_LISTING_IDS.rich,
    title: "פתח תקווה, ניר 17",
    body: "השמאות המלאה ביותר: מאפיינים, מצב משפטי, מסמכים, קומה ומפת חלקה.",
  },
  {
    id: DEMO_LISTING_IDS.full,
    title: "חולון, משה רינת 14",
    body: "מעט שדות מהשמאות. יש מפת חלקה, עסקאות באזור והערכה גסה.",
  },
  {
    id: DEMO_LISTING_IDS.noPolygon,
    title: "פתח תקווה, לאון בלום 2",
    body: "בלי קואורדינטות ובלי פוליגון, ולכן בלי מפה.",
  },
  {
    id: DEMO_LISTING_IDS.noDeals,
    title: "חד נס, כינור דויד",
    body: "יש מפת חלקה. אין נתוני עסקאות, אז כרטיסיית העסקאות מוסתרת.",
  },
  {
    id: DEMO_LISTING_IDS.sameParcel,
    title: "מזכרת בתיה, רפאל סוויסה 20ב",
    body: "עסקאות באותה חלקה, וגם שורות שמאות.",
  },
  {
    id: DEMO_LISTING_IDS.approximate,
    title: "מודיעין, הלוח העברי 10",
    body: "הפוליגון הותאם לפי נקודה. גוש וחלקה המוצגים הם 5734/49, עם תווית מיקום משוער.",
  },
] as const;

export default function MockPropertyIndexPage() {
  return (
    <article className="mx-auto w-full max-w-300 space-y-6 px-4 pt-6 pb-12 sm:px-6">
      <header className="space-y-2">
        <h1 className="text-h1 text-title">מוק דף נכס</h1>
        <p className="text-body leading-6 text-muted">
          דף לבדיקה בלבד. אין שמירה ואין רכישה אמיתית. ברירת המחדל היא דף פתוח. מצב לפני רכישה מראה כרטיס בסיסי בלי מפה.
        </p>
      </header>
      <ul className="space-y-3">
        {demos.map((demo) => (
          <li key={demo.id}>
            <Link
              href={`/mock/property/${demo.id}`}
              className="block rounded-2xl border border-border bg-card p-5 shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="text-h3 text-title">{demo.title}</span>
              <span className="mt-1 block text-body leading-6 text-muted">{demo.body}</span>
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}
