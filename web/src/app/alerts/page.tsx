import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertForm } from "@/components/alert-form";
import { getRepository, readRequestData } from "@/lib/data";

export const metadata: Metadata = {
  title: "התראות",
  description: "הרשמה להתראות על מכרזי כונס נכסים לפי אזור, סוג נכס וטווח מחיר.",
};

export default function AlertsPage() {
  return (
    <>
      <h1 className="font-serif text-3xl text-ink">התראות על מכרזים</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        השאירו פרטים ונשמור את ההרשמה. כשמכרז מתאים יפורסם, העדכון יישלח לפי האזורים
        וטווח המחיר שבחרתם.
      </p>
      <div className="mt-5">
        <Suspense fallback={<FormFallback />}>
          <Signup />
        </Suspense>
      </div>
    </>
  );
}

async function Signup() {
  const areas = await readRequestData(() => getRepository().listAreas());
  return <AlertForm areas={areas} />;
}

function FormFallback() {
  return (
    <div aria-busy="true" className="space-y-3">
      <p className="sr-only">טוענים את טופס ההרשמה</p>
      <div className="h-12 animate-pulse rounded-lg bg-line" />
      <div className="h-12 animate-pulse rounded-lg bg-line" />
      <div className="h-40 animate-pulse rounded-lg bg-line" />
    </div>
  );
}
