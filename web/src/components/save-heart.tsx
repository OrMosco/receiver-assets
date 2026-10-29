"use client";

import { useState } from "react";
import { HeartIcon } from "@/components/icons";

/** Local toggle on the product card. There is no saved-listings account behind it yet. */
export function SaveHeart() {
  const [saved, setSaved] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? "הסרה מהשמורים" : "שמירה"}
      onClick={() => setSaved((current) => !current)}
      className="absolute top-4 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-card/80 text-title shadow-sm backdrop-blur-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ltr:right-4 rtl:left-4"
    >
      <HeartIcon className="h-4 w-4" filled={saved} />
    </button>
  );
}
