import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Admin = { id: string; email: string };

/**
 * Every admin page and action starts here. A signed-in user who is not on
 * the admin_users allowlist is sent to /no-access. The database checks
 * is_admin() again on every read and write, so this is not the only gate.
 */
export const requireAdmin = cache(async (): Promise<Admin> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");

  const { data: isAdmin, error: adminError } = await supabase.rpc("is_admin");
  if (adminError) throw new Error(`is_admin failed: ${adminError.message}`);
  if (isAdmin !== true) redirect("/no-access");

  return { id: data.user.id, email: data.user.email ?? "" };
});
