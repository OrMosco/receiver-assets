"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BellIcon } from "@/components/icons";
import { useSessionUser } from "@/components/use-session-user";
import { browserSupabase } from "@/lib/supabase/browser";

const style =
  "inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-input bg-surface px-3 text-button transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

/**
 * Follow a listing (migration 025): an email when its deadline, minimum price,
 * or status changes. Signed out, the button leads to sign-in and back here.
 */
export function FollowButton({ propertyId }: { propertyId: string }) {
  const user = useSessionUser();
  const [following, setFollowing] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = browserSupabase();
    if (!supabase || !user) return;
    let cancelled = false;
    supabase
      .from("property_follows")
      .select("property_id")
      .eq("property_id", propertyId)
      .maybeSingle()
      .then(({ data }: { data: unknown }) => {
        if (!cancelled) setFollowing(Boolean(data));
      });
    return () => {
      cancelled = true;
    };
  }, [user, propertyId]);

  if (user === undefined || !browserSupabase()) return null;
  if (user === null) {
    return (
      <Link href={`/login?next=${encodeURIComponent(`/properties/${propertyId}`)}`} className={style}>
        <BellIcon className="h-4 w-4" />
        מעקב אחרי הנכס
      </Link>
    );
  }

  async function toggle() {
    const supabase = browserSupabase();
    if (!supabase || !user || following === null) return;
    setBusy(true);
    if (following) {
      const { error } = await supabase.from("property_follows").delete().eq("property_id", propertyId);
      if (!error) setFollowing(false);
    } else {
      // The follow email needs the profile's address.
      await supabase.rpc("ensure_my_profile");
      const { error } = await supabase.from("property_follows").insert({ user_id: user.id, property_id: propertyId });
      if (!error) setFollowing(true);
    }
    setBusy(false);
  }

  return (
    <button type="button" onClick={toggle} disabled={busy || following === null} aria-pressed={following ?? false} className={style}>
      <BellIcon className="h-4 w-4" />
      {following ? "במעקב · הפסקת מעקב" : "מעקב אחרי הנכס"}
    </button>
  );
}
