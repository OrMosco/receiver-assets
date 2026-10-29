"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { buttonClass, inputClass, labelClass } from "@/components/ui";
import { createClient } from "@/lib/supabase/browser";

type Step = "email" | "code";

export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      // Admins are created in the Supabase dashboard. The login never creates a user.
      options: { shouldCreateUser: false },
    });
    setBusy(false);
    if (error) {
      // Same answer for an unknown address, so the form does not reveal who is registered.
      console.error("[receiver-admin] otp", error.message);
    }
    setStep("code");
    setMessage("אם הכתובת מורשית, נשלח אליה קוד. הקוד תקף לזמן קצר.");
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { error } = await createClient().auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });
    if (error) {
      setBusy(false);
      setMessage("הקוד שגוי או שפג תוקפו.");
      return;
    }
    router.replace("/");
    router.refresh();
  }

  if (step === "email") {
    return (
      <form onSubmit={sendCode} className="space-y-4">
        <div>
          <label htmlFor="email" className={labelClass}>
            אימייל
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            dir="ltr"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
          />
        </div>
        <button type="submit" disabled={busy} className={`${buttonClass.primary} w-full`}>
          {busy ? "שולח…" : "שליחת קוד"}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={verifyCode} className="space-y-4">
      {message ? <p className="text-body text-muted">{message}</p> : null}
      <div>
        <label htmlFor="code" className={labelClass}>
          קוד מהמייל
        </label>
        <input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          pattern="[0-9]{6,10}"
          dir="ltr"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className={`${inputClass} tracking-widest`}
        />
      </div>
      <button type="submit" disabled={busy} className={`${buttonClass.primary} w-full`}>
        {busy ? "בודק…" : "כניסה"}
      </button>
      <button
        type="button"
        onClick={() => {
          setStep("email");
          setCode("");
          setMessage(null);
        }}
        className="w-full text-body text-muted underline"
      >
        כתובת אחרת
      </button>
    </form>
  );
}
