import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseEnv } from "@/lib/data";

/**
 * Supabase client for the signed-in visitor, from the session cookies
 * (docs/user-accounts.md). Listings are still read with the anon repository:
 * a signed-in user has no row policy on properties. This client is only for
 * the user's own rows: profile, alerts, favorites, follows.
 * Null when Supabase is not configured (local mock mode).
 */
export async function createSessionClient() {
  const env = supabaseEnv();
  if (!env) return null;
  const cookieStore = await cookies();
  return createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // A Server Component cannot set cookies. proxy.ts refreshes the session.
        }
      },
    },
  });
}

export type SessionClient = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
