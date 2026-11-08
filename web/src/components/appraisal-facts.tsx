import type { ReactNode } from "react";
import { CheckIcon, CloseIcon } from "@/components/icons";
import {
  apartmentPills,
  buildingPills,
  legalChecks,
  occupancyView,
  type AppraisalCheck,
  type AppraisalFacts,
  type OccupancyView,
} from "@/lib/appraisal";
import { NO_DATA } from "@/lib/property-detail";

/**
 * Pieces of /properties/[id] built from the published appraisal facts
 * (migration 019). Every piece renders with or without facts: a value that has
 * not arrived yet reads "-" (decision of 8/11/2026), and a legal check the
 * appraisal did not mention reads "?" (לא צוין). Nothing is guessed.
 */

const pillBase = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-chip";

export function PillList({ pills }: { pills: readonly string[] }) {
  if (pills.length === 0) return <NoData />;
  return (
    <ul className="flex flex-wrap gap-2">
      {pills.map((pill) => (
        <li key={pill} className={`${pillBase} border border-border text-foreground`}>
          {pill}
        </li>
      ))}
    </ul>
  );
}

export function NoData() {
  return (
    <p className="text-body text-muted">
      <span aria-hidden>{NO_DATA}</span>
      <span className="sr-only">אין מידע עדיין</span>
    </p>
  );
}

function SubSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-border pt-5">
      <h2 className="mb-3 text-h3 text-foreground">{title}</h2>
      {children}
    </div>
  );
}

/** הדירה, הבניין, and מפרט וגימור inside the property sheet. */
export function AppraisalSheetSections({ facts }: { facts: AppraisalFacts | null }) {
  return (
    <>
      <SubSection title="הדירה">
        <PillList pills={facts ? apartmentPills(facts) : []} />
      </SubSection>
      <SubSection title="הבניין">
        <PillList pills={facts ? buildingPills(facts) : []} />
      </SubSection>
      <SubSection title="מפרט וגימור">
        {facts && facts.checks.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {facts.checks.map((check) => (
              <CheckPill key={`${check.group ?? "other"}-${check.label}`} check={check} />
            ))}
          </ul>
        ) : (
          <NoData />
        )}
      </SubSection>
    </>
  );
}

/** Occupancy and the legal flags. Without facts every check reads "?". */
export function LegalCard({ facts }: { facts: AppraisalFacts | null }) {
  const occupancy = occupancyView(facts?.occupancy ?? null);
  const checks = facts
    ? legalChecks(facts)
    : legalChecks({
        has_mortgage: null,
        has_registry_notes: null,
        has_building_violations: null,
        completion_certificate_year: null,
      } as AppraisalFacts);
  return (
    <section className="rounded-2xl bg-card p-5 shadow-lg sm:p-6" aria-labelledby="legal-heading">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="legal-heading" className="text-h2 text-foreground">
          בדיקות משפטיות ורישוי
        </h2>
        <p className="text-caption text-muted">לפי נסח הטאבו ותיק הבניין, מתוך השמאות</p>
      </div>
      <ul className="flex flex-wrap gap-2">
        <li className={`${pillBase} border border-border text-foreground`}>
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${toneClass(occupancy.tone)}`} aria-hidden />
          {occupancy.long}
        </li>
        {checks.map((check) => (
          <CheckPill key={check.label} check={check} />
        ))}
      </ul>
      <p className="mt-3 text-caption text-muted">
        המידע כפי שהופיע בשמאות ואינו מחליף בדיקה משפטית. עורך הדין מטעמנו בודק אותו לפני הגשת ההצעה.
      </p>
    </section>
  );
}

/** פרטים נוספים: facts with no typed column. */
export function ExtrasCard({ facts }: { facts: AppraisalFacts | null }) {
  const extras = facts?.extras ?? [];
  return (
    <section className="rounded-2xl bg-card p-5 shadow-lg sm:p-6" aria-labelledby="extras-heading">
      <h2 id="extras-heading" className="mb-1 text-h2 text-foreground">
        פרטים נוספים
      </h2>
      {extras.length > 0 ? (
        <dl>
          {extras.map((extra) => (
            <div
              key={`${extra.group ?? "other"}-${extra.label}`}
              className="flex items-baseline justify-between gap-4 border-b border-border py-2.5 last:border-0"
            >
              <dt className="text-meta text-muted">{extra.label}</dt>
              <dd className="text-end text-body font-medium break-words text-foreground">{extra.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <NoData />
      )}
    </section>
  );
}

export function CheckPill({ check }: { check: AppraisalCheck }) {
  if (check.status === "yes") {
    return (
      <li className={`${pillBase} border border-border text-foreground`}>
        <CheckIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="sr-only">יש: </span>
        {check.label}
      </li>
    );
  }
  if (check.status === "no") {
    return (
      <li className={`${pillBase} border border-secondary bg-secondary text-muted`}>
        <CloseIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="sr-only">אין: </span>
        <span className="line-through">{check.label}</span>
      </li>
    );
  }
  return (
    <li className={`${pillBase} border border-dashed border-input text-muted`}>
      <span className="font-bold" aria-hidden>
        ?
      </span>
      <span className="sr-only">לא צוין: </span>
      {check.label}
    </li>
  );
}

export function toneClass(tone: OccupancyView["tone"]): string {
  if (tone === "success") return "bg-success";
  if (tone === "destructive") return "bg-destructive";
  if (tone === "warning") return "bg-warning";
  return "bg-input";
}
