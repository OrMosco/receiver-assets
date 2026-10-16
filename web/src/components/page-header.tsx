import type { ReactNode } from "react";

export function PageHeader({
  title,
  icon,
  actions,
}: {
  title: string;
  icon: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex h-16 items-center justify-between gap-3 border-b border-border bg-secondary/30 px-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-title/15 text-title">
          {icon}
        </div>
        <h1 className="truncate text-heading font-bold leading-tight text-title">{title}</h1>
      </div>
      {actions}
    </div>
  );
}
