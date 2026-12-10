import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";
import { PageHeader } from "@/components/page-header";
import { UserIcon } from "@/components/icons";

export const metadata: Metadata = {
  title: "התחברות והרשמה",
  description: "חשבון חינם בכונס נדל״ן: מועדפים בכל מכשיר, התראות על נכסים חדשים, ומעקב אחרי נכס.",
  robots: { index: false, follow: true },
};

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <>
      <PageHeader title="התחברות והרשמה" icon={<UserIcon />} />
      <div className="mx-auto w-full max-w-md px-4 py-6 sm:px-6">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <Suspense fallback={<div aria-busy="true" className="h-40 animate-pulse rounded-lg bg-secondary" />}>
            <Form searchParams={props.searchParams} />
          </Suspense>
        </div>
      </div>
    </>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { next, error } = await searchParams;
  return (
    <>
      {error ? (
        <p role="alert" className="mb-4 text-sm text-destructive">
          ההתחברות לא הושלמה. נסו שוב.
        </p>
      ) : null}
      <LoginForm next={typeof next === "string" ? next : "/account"} />
    </>
  );
}
