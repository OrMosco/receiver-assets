import type { ReactNode } from "react";
import { CheckIcon, CloseIcon, WarningIcon } from "@/components/icons";
import {
  apartmentPills,
  buildingPills,
  checkPresentation,
  legalChecks,
  occupancyView,
  type AppraisalCheck,
  type AppraisalFacts,
  type LegalCheck,
  type OccupancyView,
} from "@/lib/appraisal";

/**
 * Pieces of /properties/[id] built from the published appraisal facts
 * (migration 019). Rule (decision of 8/11/2026): a piece with no data is not
 * rendered at all. Once a card is shown, a legal check the appraisal did not
 * mention reads "?" (לא צוין), so a reader can tell "no" from "not stated".
 * A raised legal flag (mortgage, registry note, building violation) is a
 * warning, not a missing feature.
 */

const pillBase = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-chip";

function PillList({ pills }: { pills: readonly string[] }) {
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

function SubSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-border pt-5">
      <h2 className="mb-3 text-h3 text-foreground">{title}</h2>
      {children}
    </div>
  );
}

/** הדירה, הבניין, and מפרט וגימור inside the property sheet. Each appears only with data. */
export function AppraisalSheetSections({ facts }: { facts: AppraisalFacts | null }) {
  if (!facts) return null;
  const apartment = apartmentPills(facts);
  const building = buildingPills(facts);
  return (
    <>
      {apartment.length > 0 ? (
        <SubSection title="הדירה">
          <PillList pills={apartment} />
        </SubSection>
      ) : null}
      {building.length > 0 ? (
        <SubSection title="הבניין">
          <PillList pills={building} />
        </SubSection>
      ) : null}
      {facts.checks.length > 0 ? (
        <SubSection title="מפרט וגימור">
          <ul className="flex flex-wrap gap-2">
            {facts.checks.map((check) => (
              <CheckPill key={`${check.group ?? "other"}-${check.label}`} check={check} />
            ))}
          </ul>
        </SubSection>
      ) : null}
    </>
  );
}

/** Occupancy and the legal flags. Hidden unless the appraisal states at least one of them. */
export function LegalCard({ facts }: { facts: AppraisalFacts | null }) {
  if (!facts) return null;
  const checks = legalChecks(facts);
  const hasOccupancy = facts.occupancy !== null;
  if (!hasOccupancy && checks.every((check) => check.status === "unknown")) return null;
  const occupancy = occupancyView(facts.occupancy);
  return (
    <section className="rounded-2xl bg-card p-5 shadow-lg sm:p-6" aria-labelledby="legal-heading">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="legal-heading" className="text-h2 text-foreground">
          בדיקות משפטיות ורישוי
        </h2>
        <p className="text-caption text-muted">לפי נסח הטאבו ותיק הבניין, מתוך השמאות</p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {hasOccupancy ? (
          <li className={`${pillBase} border border-border text-foreground`}>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${toneClass(occupancy.tone)}`} aria-hidden />
            {occupancy.long}
          </li>
        ) : null}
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

/** פרטים נוספים: facts with no typed column. Hidden when there are none. */
export function ExtrasCard({ facts }: { facts: AppraisalFacts | null }) {
  const extras = facts?.extras ?? [];
  if (extras.length === 0) return null;
  return (
    <section className="rounded-2xl bg-card p-5 shadow-lg sm:p-6" aria-labelledby="extras-heading">
      <h2 id="extras-heading" className="mb-1 text-h2 text-foreground">
        פרטים נוספים
      </h2>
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
    </section>
  );
}

function CheckPill({ check }: { check: AppraisalCheck | LegalCheck }) {
  const view = checkPresentation(check.status);
  if (check.status === "flagged") {
    return (
      <li className={`${pillBase} border border-warning-text bg-warning-tint text-warning-text`}>
        <WarningIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="sr-only">{view.sr}</span>
        {check.label}
      </li>
    );
  }
  if (check.status === "yes") {
    return (
      <li className={`${pillBase} border border-border text-foreground`}>
        <CheckIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="sr-only">{view.sr}</span>
        {check.label}
      </li>
    );
  }
  if (check.status === "no") {
    return (
      <li className={`${pillBase} border border-secondary bg-secondary text-muted`}>
        <CloseIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="sr-only">{view.sr}</span>
        {view.strike ? <span className="line-through">{check.label}</span> : check.label}
      </li>
    );
  }
  return (
    <li className={`${pillBase} border border-dashed border-input text-muted`}>
      <span className="font-bold" aria-hidden>
        ?
      </span>
      <span className="sr-only">{view.sr}</span>
      {check.label}
    </li>
  );
}

function toneClass(tone: OccupancyView["tone"]): string {
  if (tone === "success") return "bg-success";
  if (tone === "destructive") return "bg-destructive";
  if (tone === "warning") return "bg-warning";
  return "bg-input";
}
