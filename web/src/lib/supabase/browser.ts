"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const URL_VALUE = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

/** False in local mock mode, where account features hide themselves. */
export const accountsConfigured = Boolean(URL_VALUE && ANON_KEY);

let client: SupabaseClient | null | undefined;

/**
 * The visitor's session in the browser, shared with the server through cookies.
 * Null when the public Supabase values are missing (local mock mode).
 */
export function browserSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  client = accountsConfigured ? createBrowserClient(URL_VALUE, ANON_KEY) : null;
  return client;
}
