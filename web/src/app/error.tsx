"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="py-8">
      <h1 className="font-serif text-3xl">לא הצלחנו לטעון את הנתונים</h1>
      <p className="mt-3 text-sm leading-6 text-muted">משהו השתבש בטעינת הנתונים. נסו שוב בעוד רגע.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-5 inline-flex h-12 items-center justify-center rounded-lg bg-pine px-5 text-base font-medium text-white"
      >
        נסו שוב
      </button>
    </div>
  );
}
