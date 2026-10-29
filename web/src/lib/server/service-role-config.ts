/**
 * Server configuration for the Supabase service role.
 * The key is never a NEXT_PUBLIC_ variable. Callers pass `process.env` in;
 * this module does not read the environment itself, so a test can pass a fake.
 * Do not import it from a client component.
 */

const SERVICE_ROLE_ENV = ["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_");
const PUBLIC_URL_ENV = ["NEXT", "PUBLIC", "SUPABASE", "URL"].join("_");
const PUBLIC_ANON_ENV = ["NEXT", "PUBLIC", "SUPABASE", "ANON", "KEY"].join("_");

export type ServiceRoleConfig = {
  url: string;
  serviceRoleKey: string;
};

export function readServiceRoleConfig(env: Record<string, string | undefined>): ServiceRoleConfig {
  const url = (env.SUPABASE_URL || env[PUBLIC_URL_ENV] || "").trim();
  const serviceRoleKey = (env[SERVICE_ROLE_ENV] || "").trim();
  const anonKey = (env[PUBLIC_ANON_ENV] || "").trim();
  if (!url || !serviceRoleKey) {
    throw new Error(
      "Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY on the server.",
    );
  }
  if (anonKey && serviceRoleKey === anonKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY must not be the anon key.");
  }
  return { url, serviceRoleKey };
}
