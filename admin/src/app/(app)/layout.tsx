import Link from "next/link";
import { signOut } from "@/app/actions";
import { buttonClass } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";

export default async function AdminLayout({ children }: LayoutProps<"/">) {
  const admin = await requireAdmin();

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Link href="/" className="text-type-title text-title">
            ניהול · מודעות מקוריות
          </Link>
          <nav className="flex items-center gap-1 text-body">
            <Link href="/" className="rounded-lg px-3 py-1.5 hover:bg-tint">
              מודעות
            </Link>
            <Link href="/sources/new" className="rounded-lg px-3 py-1.5 hover:bg-tint">
              העלאה
            </Link>
          </nav>
          <div className="ms-auto flex items-center gap-3">
            <span className="hidden text-meta text-muted sm:inline">{admin.email}</span>
            <form action={signOut}>
              <button type="submit" className={buttonClass.secondary}>
                יציאה
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </>
  );
}
