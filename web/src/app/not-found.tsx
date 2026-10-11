import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-8">
      <h1 className="font-serif text-3xl">הנכס לא נמצא</h1>
      <p className="mt-3 text-sm leading-6 text-muted">
        ייתכן שהמכרז אינו פעיל, או שהקישור אינו מעודכן.
      </p>
      <Link
        href="/"
        className="mt-5 inline-flex h-12 items-center justify-center rounded-lg bg-pine px-5 text-base font-medium text-white"
      >
        לרשימת הנכסים
      </Link>
    </div>
  );
}
