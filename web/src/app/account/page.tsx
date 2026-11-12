import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { signOutAction, stopAlertsAction, unfollowAction } from "@/app/account/actions";
import { AlertsForm, ProfileForm, type CurrentAlerts } from "@/components/account-forms";
import { buttonClass } from "@/components/button";
import { UserIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { PropertyCard } from "@/components/property-card";
import { getRepository, readRequestData } from "@/lib/data";
import type { PropertyListItem } from "@/lib/data/repository";
import { createSessionClient } from "@/lib/supabase/server";
import { compareAreas } from "@/lib/query";
import { isAlertFrequency } from "@/lib/validate";

export const metadata: Metadata = {
  title: "החשבון שלי",
  robots: { index: false, follow: false },
};

const card = "rounded-2xl border border-border bg-card p-5 shadow-sm";

export default function AccountPage() {
  return (
    <>
      <PageHeader title="החשבון שלי" icon={<UserIcon />} />
      <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        <Suspense fallback={<div aria-busy="true" className="h-64 animate-pulse rounded-2xl bg-secondary" />}>
          <Account />
        </Suspense>
      </div>
    </>
  );
}

async function Account() {
  const supabase = await createSessionClient();
  if (!supabase) {
    return <p className="text-sm text-muted">החשבונות אינם זמינים בסביבה הזו.</p>;
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login?next=/account");

  // The user's own rows run as the user; listings and areas come from the anon repository.
  const [profile, alerts, favorites, follows, catalog] = await Promise.all([
    supabase.from("profiles").select("full_name, phone").maybeSingle(),
    supabase.rpc("my_alerts").maybeSingle(),
    supabase.from("user_favorites").select("property_id").order("created_at", { ascending: false }),
    supabase.from("property_follows").select("property_id").order("created_at", { ascending: false }),
    readRequestData(async () => {
      const repository = getRepository();
      const [areas, listings] = await Promise.all([
        repository.listAreas(),
        repository.listActiveProperties({ areaId: null, cities: [], propertyTypes: [] }),
      ]);
      return { areas, listings };
    }),
  ]);

  const byId = new Map(catalog.listings.map((listing) => [listing.id, listing]));
  const pick = (rows: { property_id: string }[] | null) =>
    (rows ?? []).flatMap((row) => {
      const listing = byId.get(row.property_id);
      return listing ? [listing] : [];
    });
  const saved = pick(favorites.data);
  const followed = pick(follows.data);
  const current = toCurrentAlerts(alerts.data);
  const profileRow = profile.data as { full_name: string | null; phone: string | null } | null;

  return (
    <>
      <section className={card} aria-labelledby="profile-heading">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="profile-heading" className="text-h2 text-title">
            פרטים
          </h2>
          <span dir="ltr" className="text-sm text-muted">
            {auth.user.email}
          </span>
        </div>
        <ProfileForm fullName={profileRow?.full_name ?? null} phone={profileRow?.phone ?? null} />
      </section>

      <section className={card} aria-labelledby="alerts-heading">
        <h2 id="alerts-heading" className="mb-1 text-h2 text-title">
          התראות על נכסים חדשים
        </h2>
        <p className="mb-4 text-sm leading-6 text-muted">
          {current?.active
            ? "ההתראות פעילות. אפשר לשנות ערים ותדירות בכל זמן."
            : "בחרו ערים ותדירות, ונשלח מייל כשמתפרסם נכס חדש."}
        </p>
        <AlertsForm areas={[...catalog.areas].sort(compareAreas)} current={current} />
        {current?.active ? (
          <form action={stopAlertsAction} className="mt-3">
            <button type="submit" className="text-sm text-destructive hover:underline">
              הפסקת ההתראות
            </button>
          </form>
        ) : null}
      </section>

      <ListingsSection
        id="saved"
        title="נכסים שמורים"
        empty="עוד לא שמרתם נכסים. לחיצה על הלב בכרטיס נכס שומרת אותו כאן, בכל מכשיר."
        listings={saved}
      />

      <ListingsSection
        id="following"
        title="נכסים במעקב"
        empty="עוד לא עקבתם אחרי נכס. בדף נכס, ״מעקב אחרי הנכס״ שולח מייל כשהמועד, המחיר או הסטטוס משתנים."
        listings={followed}
        action={(listing) => (
          <form action={unfollowAction}>
            <input type="hidden" name="propertyId" value={listing.id} />
            <button type="submit" className="text-sm text-primary hover:underline">
              הפסקת מעקב
            </button>
          </form>
        )}
      />

      <form action={signOutAction}>
        <button type="submit" className={buttonClass("secondary", "px-5")}>
          התנתקות
        </button>
      </form>
    </>
  );
}

function ListingsSection({
  id,
  title,
  empty,
  listings,
  action,
}: {
  id: string;
  title: string;
  empty: string;
  listings: PropertyListItem[];
  action?: (listing: PropertyListItem) => ReactNode;
}) {
  return (
    <section className={card} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="mb-4 text-h2 text-title">
        {title}
        {listings.length > 0 ? <span className="ms-2 text-meta font-normal text-muted">{listings.length}</span> : null}
      </h2>
      {listings.length === 0 ? (
        <p className="text-sm leading-6 text-muted">
          {empty}{" "}
          <Link href="/" className="text-primary hover:underline">
            לנכסים הפעילים
          </Link>
        </p>
      ) : (
        <ul className="space-y-3">
          {listings.map((listing) => (
            <li key={listing.id} className="space-y-1">
              <PropertyCard property={listing} layout="list" />
              {action ? action(listing) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function toCurrentAlerts(row: unknown): CurrentAlerts | null {
  if (!row || typeof row !== "object") return null;
  const value = row as { status?: unknown; frequency?: unknown; area_ids?: unknown };
  return {
    active: value.status === "active",
    frequency: isAlertFrequency(value.frequency) ? value.frequency : "immediate",
    areaIds: Array.isArray(value.area_ids) ? value.area_ids.filter((id): id is string => typeof id === "string") : [],
  };
}
