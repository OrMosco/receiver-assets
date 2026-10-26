const buttonBase =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg px-4 text-button transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

export const buttonClass = {
  primary: `${buttonBase} bg-primary text-primary-foreground shadow hover:bg-primary-hover`,
  secondary: `${buttonBase} border border-input bg-surface hover:bg-accent`,
  danger: `${buttonBase} border border-destructive bg-surface text-destructive hover:bg-accent`,
} as const;

export const inputClass =
  "h-9 w-full rounded-lg border border-input bg-surface px-3 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const textareaClass =
  "min-h-24 w-full rounded-lg border border-input bg-surface px-3 py-2 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const labelClass = "mb-1 block text-label text-foreground";

export const chipClass = "inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-badge";

export const cardClass = "rounded-lg border border-border bg-card";
