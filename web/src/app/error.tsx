"use client";

import { BuildingIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <>
      <PageHeader title="לא הצלחנו לטעון את הנתונים" icon={<BuildingIcon />} />
      <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
        <p className="text-sm leading-6 text-muted-foreground">משהו השתבש בטעינת הנתונים. נסו שוב בעוד רגע.</p>
        <button
          type="button"
          onClick={reset}
          className="mt-5 inline-flex h-9 items-center justify-center rounded-md bg-brand px-4 text-sm font-medium text-white shadow hover:bg-brand-hover"
        >
          נסו שוב
        </button>
      </div>
    </>
  );
}
