"use client";

import { useEffect, useState } from "react";
import { accountsConfigured, browserSupabase } from "@/lib/supabase/browser";

export type SessionUser = { id: string; email: string | null };

/**
 * The signed-in user in the browser, or null. Undefined until the session is
 * read, so a component can render the signed-out state first without a flash
 * of wrong content. Follows sign-in and sign-out in other tabs.
 */
export function useSessionUser(): SessionUser | null | undefined {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  useEffect(() => {
    const supabase = browserSupabase();
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const current = data.session?.user;
      setUser(current ? { id: current.id, email: current.email ?? null } : null);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ? { id: session.user.id, email: session.user.email ?? null } : null);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);
  // Without Supabase (local mock mode) there is never a session.
  return accountsConfigured ? user : null;
}
