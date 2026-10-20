import "server-only";

import { io } from "next/cache";
import { createMockRepository } from "@/lib/data/mock";
import type { Repository } from "@/lib/data/repository";
import { resolveDataSource } from "@/lib/data/source";
import { createSupabaseRepository } from "@/lib/data/supabase";

const PUBLIC_PREFIX = ["NEXT", "PUBLIC", "SUPABASE"].join("_");
const MOCKS_FLAG = ["NEXT", "PUBLIC", "USE", "MOCKS"].join("_");

/**
 * Read at request time. The names are assembled so the bundler does not inline
 * NEXT_PUBLIC_* values from the build environment.
 */
function envValue(name: string): string {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

function publicEnv(suffix: string): string {
  return envValue(`${PUBLIC_PREFIX}_${suffix}`);
}

export function supabaseEnv(): { url: string; anonKey: string } | null {
  const url = publicEnv("URL");
  const anonKey = publicEnv("ANON_KEY");
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function getRepository(): Repository {
  try {
    const decision = resolveDataSource({
      nodeEnv: process.env.NODE_ENV,
      supabaseUrl: publicEnv("URL"),
      supabaseAnonKey: publicEnv("ANON_KEY"),
      useMocks: envValue(MOCKS_FLAG),
    });
    if (decision.kind === "supabase") {
      return createSupabaseRepository(decision.url, decision.anonKey);
    }
    return createMockRepository();
  } catch (error) {
    console.error("[receiver-properties] data source", error);
    throw error;
  }
}

/** Keeps clock-dependent reads out of the prerendered shell. */
export async function readRequestData<T>(read: () => Promise<T>): Promise<T> {
  await io();
  return read();
}
