"use client";

import { useEffect } from "react";
import { Button } from "@/components/button";
import { BuildingIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <>
      <PageHeader title="לא הצלחנו לטעון את הנתונים" icon={<BuildingIcon />} />
      <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
        <p className="text-sm leading-6 text-muted">
          לא הצלחנו לטעון את הנתונים מהמסד. האתר לא מציג נתוני דוגמה.
        </p>
        <Button className="mt-5 px-4" onClick={reset}>
          נסו שוב
        </Button>
      </div>
    </>
  );
}
