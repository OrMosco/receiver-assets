import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Service-role client. The key stays on the server that constructs this.
 * Next.js routes should use `getServiceRoleClient` in `service-role.ts`, which
 * is marked server-only. Scripts may call this helper with `readServiceRoleConfig`.
 */
export function createServiceRoleClient(url: string, serviceRoleKey: string): SupabaseClient {
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
