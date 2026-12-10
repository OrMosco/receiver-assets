"use client";

import Link from "next/link";
import { useSessionUser } from "@/components/use-session-user";

/**
 * Desktop sign-up and login pills on the left of the header (docs/user-accounts.md).
 * Signed in, they become one "החשבון שלי" pill. The session is read in the
 * browser, so the server-rendered header stays static.
 */
const pillBase =
  "inline-flex h-10 items-center justify-center rounded-full px-5 text-button font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const primary = `${pillBase} bg-primary text-primary-foreground shadow hover:bg-primary-hover`;
const outline = `${pillBase} border border-primary bg-surface text-primary hover:bg-tint`;

export function HeaderAuthButtons() {
  const user = useSessionUser();
  if (user) {
    return (
      <div className="hidden items-center gap-2 md:flex">
        <Link href="/account" className={outline}>
          החשבון שלי
        </Link>
      </div>
    );
  }
  return (
    <div className="hidden items-center gap-2 md:flex">
      <Link href="/login" className={primary}>
        הרשמה חינם
      </Link>
      <Link href="/login" className={outline}>
        התחברות
      </Link>
    </div>
  );
}
