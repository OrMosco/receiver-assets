import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-h1 text-title">לא נמצא</h1>
      <p className="mt-2 text-body text-muted">המודעה לא קיימת, או שאין לך הרשאה לראות אותה.</p>
      <Link href="/" className="mt-4 inline-block text-primary underline">
        חזרה לרשימה
      </Link>
    </main>
  );
}
