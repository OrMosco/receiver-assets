"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/button";
import { safeNextPath } from "@/lib/account";
import { browserSupabase } from "@/lib/supabase/browser";

const fieldClass =
  "h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20";

type Step = "email" | "code";

/**
 * Sign-in and sign-up are the same flow (docs/user-accounts.md): Google, or a
 * six-digit code sent by email. A new address gets an account on its first code.
 */
export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const supabase = browserSupabase();
  const target = safeNextPath(next);
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!supabase) {
    return <p className="text-sm text-muted">ההתחברות אינה זמינה בסביבה הזו.</p>;
  }
  const client = supabase;

  async function google() {
    setBusy(true);
    setMessage(null);
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(target)}`;
    const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (error) {
      setBusy(false);
      setMessage("ההתחברות עם Google לא הצליחה. נסו שוב או התחברו עם קוד במייל.");
    }
  }

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setMessage("יש להזין כתובת אימייל תקינה.");
      return;
    }
    setBusy(true);
    setMessage(null);
    const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(target)}`;
    const { error } = await client.auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: true, emailRedirectTo },
    });
    setBusy(false);
    if (error) {
      setMessage(
        error.status === 429 ? "נשלחו יותר מדי קודים. נסו שוב בעוד כמה דקות." : "לא הצלחנו לשלוח קוד. נסו שוב בעוד רגע.",
      );
      return;
    }
    setEmail(address);
    setStep("code");
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { error } = await client.auth.verifyOtp({ email, token: code.trim(), type: "email" });
    if (error) {
      setBusy(false);
      setMessage("הקוד שגוי או שפג תוקפו.");
      return;
    }
    await client.rpc("ensure_my_profile");
    router.replace(target);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {message ? (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-surface px-3 py-2 text-sm text-destructive">
          {message}
        </p>
      ) : null}

      {step === "email" ? (
        <>
          <Button type="button" variant="secondary" onClick={google} disabled={busy} className="w-full px-4">
            המשך עם Google
          </Button>
          <div className="flex items-center gap-3 text-xs text-muted" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />
            או
            <span className="h-px flex-1 bg-border" />
          </div>
          <form onSubmit={sendCode} className="space-y-3" noValidate>
            <label htmlFor="login-email" className="block text-sm font-medium text-foreground">
              אימייל
            </label>
            <input
              id="login-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={`${fieldClass} text-start`}
            />
            <Button type="submit" disabled={busy} className="w-full px-4">
              {busy ? "שולחים…" : "שליחת קוד למייל"}
            </Button>
          </form>
        </>
      ) : (
        <form onSubmit={verify} className="space-y-3">
          <p className="text-sm leading-6 text-muted">
            שלחנו קוד בן 6 ספרות אל <span dir="ltr">{email}</span>. הקוד תקף לזמן קצר.
          </p>
          <label htmlFor="login-code" className="block text-sm font-medium text-foreground">
            קוד
          </label>
          <input
            id="login-code"
            dir="ltr"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={10}
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className={`${fieldClass} text-center tracking-widest`}
          />
          <Button type="submit" disabled={busy || code.trim().length < 6} className="w-full px-4">
            {busy ? "מתחברים…" : "התחברות"}
          </Button>
          <button
            type="button"
            onClick={() => {
              setStep("email");
              setCode("");
              setMessage(null);
            }}
            className="w-full text-sm text-primary hover:underline"
          >
            שינוי כתובת או שליחה חוזרת
          </button>
        </form>
      )}

      <p className="text-xs leading-5 text-muted">
        ההרשמה חינם. החשבון שומר את המועדפים, את ההתראות ואת הנכסים שאתם עוקבים אחריהם.{" "}
        <Link href="/alerts" className="text-primary hover:underline">
          אפשר גם להירשם להתראות בלי חשבון
        </Link>
        .
      </p>
    </div>
  );
}
