import Link from "next/link";
import { MOCK_ACCESS_MODES, type MockAccessMode } from "@/lib/mock-property/locks";
import { mockPropertyHref, type MockTabId } from "@/lib/mock-property/view";

const labels: Record<MockAccessMode, string> = {
  opened: "דף פתוח",
  locked: "לפני רכישה",
};

export function AccessSwitcher({ id, access, tab }: { id: string; access: MockAccessMode; tab: MockTabId }) {
  return (
    <nav aria-label="מצב תצוגה (מוק)" className="rounded-2xl border border-border bg-card p-3">
      <p className="text-label text-title">מצב תצוגה (מוק)</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {MOCK_ACCESS_MODES.map((mode) => {
          const current = mode === access;
          return (
            <li key={mode}>
              <Link
                href={mockPropertyHref(id, mode, tab)}
                aria-current={current ? "page" : undefined}
                className={`inline-flex h-9 items-center rounded-lg px-3 text-button focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  current ? "bg-primary text-primary-foreground" : "border border-border text-foreground hover:bg-secondary"
                }`}
              >
                {labels[mode]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
