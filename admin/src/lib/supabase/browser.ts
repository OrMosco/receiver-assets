"use client";

import { createBrowserClient } from "@supabase/ssr";

/** Same session as the server, read from cookies. Used for direct uploads. */
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  return createBrowserClient(url, anonKey);
}
