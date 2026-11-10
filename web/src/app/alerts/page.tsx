import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertForm } from "@/components/alert-form";
import { BellIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { getRepository, readRequestData } from "@/lib/data";

export const metadata: Metadata = {
  title: "התראות",
  description: "הרשמה להתראות במייל על נכסי כונס חדשים בערים שבחרתם.",
};

export default function AlertsPage() {
  return (
    <>
      <PageHeader title="התראות" icon={<BellIcon />} />
      <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6">
        <p className="mb-5 text-sm leading-6 text-muted">
          בחרו ערים והשאירו אימייל. כשמתפרסם נכס חדש באחת מהן, נשלח אליכם מייל. ההתראות
          מתחילות אחרי שתאשרו את הכתובת בקישור שיישלח אליכם.
        </p>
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
    <div aria-busy="true" className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <p className="sr-only">טוענים את טופס ההרשמה</p>
      <div className="h-9 animate-pulse rounded-lg bg-secondary" />
      <div className="h-9 animate-pulse rounded-lg bg-secondary" />
      <div className="h-40 animate-pulse rounded-lg bg-secondary" />
    </div>
  );
}
