import "server-only";

import { io } from "next/cache";
import { createMockRepository } from "@/lib/data/mock";
import type { Repository } from "@/lib/data/repository";
import { createSupabaseRepository } from "@/lib/data/supabase";

const SUPABASE_URL = "NEXT_PUBLIC_SUPABASE_URL";
const SUPABASE_ANON_KEY = "NEXT_PUBLIC_SUPABASE_ANON_KEY";

/**
 * Bracket access so Next does not inline the public env vars at build time.
 * Both must be set. If either is missing, the mock fixtures are used.
 */
export function supabaseEnv(): { url: string; anonKey: string } | null {
  const url = process.env[SUPABASE_URL]?.trim() ?? "";
  const anonKey = process.env[SUPABASE_ANON_KEY]?.trim() ?? "";
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function getRepository(): Repository {
  const env = supabaseEnv();
  if (env) return createSupabaseRepository(env.url, env.anonKey);
  return createMockRepository();
}

/** Keeps clock-dependent reads out of the prerendered shell. */
export async function readRequestData<T>(read: () => Promise<T>): Promise<T> {
  await io();
  return read();
}
