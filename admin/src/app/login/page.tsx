import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "כניסה" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <h1 className="mb-1 text-h1 text-title">כניסה לניהול</h1>
      <p className="mb-6 text-body text-muted">נשלח קוד חד-פעמי למייל. רק כתובות מורשות יכולות להיכנס.</p>
      <LoginForm />
    </main>
  );
}
