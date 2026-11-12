"use client";

import { HeartIcon } from "@/components/icons";
import { toggleFavorite, useFavoriteIds } from "@/components/favorite-store";

/** Round favorite control. Stored in this browser, and synced to the account when signed in (AccountSync). */
export function SaveHeart({ id, className }: { id: string; className?: string }) {
  const ids = useFavoriteIds();
  const saved = ids.includes(id);
  const place = className ?? "top-4 ltr:right-4 rtl:left-4";
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? "הסרה מהמועדפים" : "שמירה למועדפים"}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        toggleFavorite(id);
      }}
      className={`absolute z-20 flex h-9 w-9 items-center justify-center rounded-full bg-card/80 shadow-sm backdrop-blur-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${saved ? "text-primary" : "text-title"} ${place}`}
    >
      <HeartIcon className="h-4 w-4" filled={saved} />
    </button>
  );
}
