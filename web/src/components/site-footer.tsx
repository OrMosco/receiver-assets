import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="border-t border-border py-6 text-xs leading-5 text-muted">
      <p>המידע באתר נועד לעיון. תנאי המכרז הקובעים מופיעים במסמך של עורך הדין.</p>
      <p className="mt-2">
        <Link
          href="/credits"
          className="rounded-lg text-foreground underline decoration-border underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          קרדיט לתמונות
        </Link>
      </p>
    </footer>
  );
}
