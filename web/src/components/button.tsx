import type { ButtonHTMLAttributes } from "react";

const base =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

const variants = {
  primary: "bg-primary text-primary-foreground shadow hover:bg-primary-hover",
  secondary: "border border-input bg-surface hover:bg-accent",
} as const;

export type ButtonVariant = keyof typeof variants;

export function buttonClass(variant: ButtonVariant = "primary", className = "px-4"): string {
  return `${base} ${variants[variant]} ${className}`.trim();
}

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button type={type} className={buttonClass(variant, className || "px-4")} {...props} />;
}
