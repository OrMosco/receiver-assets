import { NextResponse } from "next/server";
import { safeNextPath } from "@/lib/account";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * Google sends the visitor back here with a one-time code. The code becomes a
 * session cookie, the profile row is created, and the visitor continues to
 * `next` (a path on this site only).
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const next = safeNextPath(url.searchParams.get("next"));
  const code = url.searchParams.get("code");
  const failed = NextResponse.redirect(new URL(`/login?error=1&next=${encodeURIComponent(next)}`, url.origin));
  if (!code) return failed;

  const supabase = await createSessionClient();
  if (!supabase) return failed;
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("[receiver-properties] oauth callback", error.message);
    return failed;
  }
  const { error: profileError } = await supabase.rpc("ensure_my_profile");
  if (profileError) console.error("[receiver-properties] ensure_my_profile", profileError.message);
  return NextResponse.redirect(new URL(next, url.origin));
}
