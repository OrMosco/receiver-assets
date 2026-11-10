import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertLinkForm } from "@/components/alert-link-form";
import { BellIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = {
  title: "אישור הרשמה להתראות",
  robots: { index: false, follow: false },
};

/** Opened from the link in an email: /alerts/confirm?token=… */
export default function ConfirmPage(props: PageProps<"/alerts/confirm">) {
  return (
    <>
      <PageHeader title="אישור הרשמה להתראות" icon={<BellIcon />} />
      <div className="mx-auto w-full max-w-md px-4 py-6 sm:px-6">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <p className="mb-5 text-sm leading-6 text-muted">לחצו על הכפתור כדי לאשר את הכתובת ולהתחיל לקבל התראות על נכסים חדשים.</p>
          <Suspense fallback={<div aria-busy="true" className="h-9 animate-pulse rounded-lg bg-secondary" />}>
            <TokenForm searchParams={props.searchParams} />
          </Suspense>
        </div>
      </div>
    </>
  );
}

async function TokenForm({ searchParams }: { searchParams: PageProps<"/alerts/confirm">["searchParams"] }) {
  const { token } = await searchParams;
  return <AlertLinkForm kind="confirm" token={typeof token === "string" ? token : ""} />;
}
