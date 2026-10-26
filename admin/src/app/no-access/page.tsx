import { signOut } from "@/app/actions";
import { buttonClass } from "@/components/ui";

export default function NoAccessPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <h1 className="mb-2 text-h1 text-title">אין הרשאה</h1>
      <p className="mb-6 text-body text-muted">המשתמש מחובר, אבל הוא לא ברשימת המנהלים.</p>
      <form action={signOut}>
        <button type="submit" className={buttonClass.secondary}>
          יציאה
        </button>
      </form>
    </main>
  );
}
