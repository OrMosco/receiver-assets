/**
 * Desktop sign-up and login pills on the left of the header.
 * There are no auth routes yet, so these are inert placeholders until sign-in ships.
 */
const pillBase =
  "inline-flex h-10 items-center justify-center rounded-full px-5 text-button font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function HeaderAuthButtons() {
  return (
    <div className="hidden items-center gap-2 md:flex">
      <button
        type="button"
        title="בקרוב"
        data-placeholder="signup"
        className={`${pillBase} bg-primary text-primary-foreground shadow hover:bg-primary-hover`}
      >
        הרשמה חינם
      </button>
      <button
        type="button"
        title="בקרוב"
        data-placeholder="login"
        className={`${pillBase} border border-primary bg-surface text-primary hover:bg-tint`}
      >
        התחברות
      </button>
    </div>
  );
}
