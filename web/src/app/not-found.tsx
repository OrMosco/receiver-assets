import Link from "next/link";
import { BuildingIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";

export default function NotFound() {
  return (
    <>
      <PageHeader title="הנכס לא נמצא" icon={<BuildingIcon />} />
      <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
        <p className="text-sm leading-6 text-muted-foreground">ייתכן שהמכרז אינו פעיל, או שהקישור אינו מעודכן.</p>
        <Link
          href="/"
          className="mt-5 inline-flex h-9 items-center justify-center rounded-md bg-brand px-4 text-sm font-medium text-white shadow hover:bg-brand-hover"
        >
          לרשימת הנכסים
        </Link>
      </div>
    </>
  );
}
