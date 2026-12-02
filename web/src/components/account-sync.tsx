"use client";

import { useEffect, useRef } from "react";
import { readFavoriteIds, replaceFavoriteIds, useFavoriteIds } from "@/components/favorite-store";
import { useSessionUser } from "@/components/use-session-user";
import { favoritesDiff, mergeFavorites } from "@/lib/account";
import { browserSupabase } from "@/lib/supabase/browser";

/**
 * Keeps the hearts in this browser and the account's favorites the same
 * (migration 025). On sign-in the two lists are merged, so nothing is lost
 * from either side. After that, each heart click is mirrored to the account.
 * Signed out, favorites stay in this browser only, as before.
 */
export function AccountSync() {
  const user = useSessionUser();
  const ids = useFavoriteIds();
  const synced = useRef<readonly string[] | null>(null);

  useEffect(() => {
    const supabase = browserSupabase();
    if (!supabase || !user) {
      synced.current = null;
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.from("user_favorites").select("property_id");
      if (cancelled || error) return;
      const server = (data ?? []).map((row: { property_id: string }) => row.property_id);
      const { merged, toServer } = mergeFavorites(readFavoriteIds(), server);
      if (toServer.length > 0) {
        await supabase
          .from("user_favorites")
          .upsert(toServer.map((property_id) => ({ user_id: user.id, property_id })), { ignoreDuplicates: true });
      }
      if (cancelled) return;
      synced.current = merged;
      replaceFavoriteIds(merged);
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    const supabase = browserSupabase();
    const before = synced.current;
    if (!supabase || !user || before === null) return;
    const { added, removed } = favoritesDiff(before, ids);
    if (added.length === 0 && removed.length === 0) return;
    synced.current = ids;
    if (added.length > 0) {
      void supabase
        .from("user_favorites")
        .upsert(added.map((property_id) => ({ user_id: user.id, property_id })), { ignoreDuplicates: true });
    }
    if (removed.length > 0) {
      void supabase.from("user_favorites").delete().in("property_id", removed);
    }
  }, [ids, user]);

  return null;
}
