import "server-only";

import { io } from "next/cache";
import { createMockRepository } from "@/lib/data/mock";
import type { Repository } from "@/lib/data/repository";
import { createSupabaseRepository } from "@/lib/data/supabase";

const PUBLIC_PREFIX = ["NEXT", "PUBLIC", "SUPABASE"].join("_");

/**
 * Read at request time. The names are assembled so the bundler does not inline
 * NEXT_PUBLIC_* values from the build environment. Both must be set; if either
 * is missing, the mock fixtures are used.
 */
export function supabaseEnv(): { url: string; anonKey: string } | null {
  const url = publicEnv("URL");
  const anonKey = publicEnv("ANON_KEY");
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

function publicEnv(suffix: string): string {
  const value = process.env[`${PUBLIC_PREFIX}_${suffix}`];
  return typeof value === "string" ? value.trim() : "";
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
