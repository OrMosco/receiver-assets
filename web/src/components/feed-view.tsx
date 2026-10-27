"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  FEED_VIEW_STORAGE_KEY,
  feedHref,
  feedViewStorageValue,
  resolveFeedView,
  type FeedView,
} from "@/lib/filters";

export function writeFeedView(view: FeedView) {
  try {
    localStorage.setItem(FEED_VIEW_STORAGE_KEY, view);
  } catch {
    // Private mode can block storage. The query param still carries the choice.
  }
}

export function readFeedView(): FeedView | null {
  try {
    return feedViewStorageValue(localStorage.getItem(FEED_VIEW_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** On `/` with no `view` param, restore a stored list choice into the URL. */
export function FeedViewMemory() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    if (pathname !== "/") return;
    const raw = searchParams.get("view");
    if (raw === "list" || raw === "cards") {
      writeFeedView(raw);
      return;
    }
    if (raw) return;
    if (readFeedView() !== "list") return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("view", "list");
    router.replace(`/?${params.toString()}`, { scroll: false });
  }, [pathname, router, searchParams]);

  return null;
}

/** Wordmark and other home links keep the saved view and drop feed filters. */
export function FeedHomeLink({ className, children }: { className: string; children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [stored, setStored] = useState<FeedView | null>(null);

  useEffect(() => {
    setStored(readFeedView());
  }, [pathname, searchParams]);

  const urlView = pathname === "/" ? searchParams.get("view") : null;
  const view = resolveFeedView(urlView, stored);

  return (
    <Link href={feedHref({ view })} className={className}>
      {children}
    </Link>
  );
}
