export default function Loading() {
  return (
    <div
      className="flex min-h-page flex-col items-center justify-center gap-4 px-4"
      aria-busy="true"
      aria-live="polite"
    >
      <p className="sr-only">טוענים את האתר</p>
      <span
        className="size-10 animate-spin rounded-full border-2 border-tint border-t-primary"
        aria-hidden="true"
      />
    </div>
  );
}
