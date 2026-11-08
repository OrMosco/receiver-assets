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
import { formatDate } from "@/lib/format";

/**
 * Sections built from the published appraisal facts (migration 019). Each
 * section renders only when it has data, so a listing without an appraisal
 * looks exactly as before. Missing values are never guessed: a legal check the
 * appraisal did not mention reads "?" (לא צוין).
 */
export function AppraisalSections({ facts }: { facts: AppraisalFacts }) {
  const apartment = apartmentPills(facts);
  const building = buildingPills(facts);
  const legal = legalChecks(facts);
  const occupancy = occupancyView(facts.occupancy);
  const showLegal = facts.occupancy !== null || legal.some((check) => check.status !== "unknown");
  const source = facts.appraisal_date ? `לפי השמאות מ-${formatDate(facts.appraisal_date)}` : "לפי השמאות";

  return (
    <>
      {apartment.length > 0 || building.length > 0 ? (
        <section className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-sm" aria-labelledby="appraisal-details-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="appraisal-details-heading" className="text-lead font-semibold text-foreground">
              פרטי הנכס
            </h2>
            <p className="text-caption text-muted">{source}</p>
          </div>
          {apartment.length > 0 ? <PillGroup title="הדירה" pills={apartment} /> : null}
          {building.length > 0 ? <PillGroup title="הבניין" pills={building} /> : null}
        </section>
      ) : null}

      {showLegal ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm" aria-labelledby="appraisal-legal-heading">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="appraisal-legal-heading" className="text-lead font-semibold text-foreground">
              בדיקות משפטיות ורישוי
            </h2>
            <p className="text-caption text-muted">{source}</p>
          </div>
          <ul className="flex flex-wrap gap-2">
            <li className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-chip text-foreground">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${toneClass(occupancy.tone)}`} aria-hidden />
              {occupancy.long}
            </li>
            {legal.map((check) => (
              <CheckPill key={check.label} check={check} />
            ))}
          </ul>
          <p className="mt-3 text-caption text-muted">המידע כפי שהופיע בשמאות ואינו מחליף בדיקה משפטית.</p>
        </section>
      ) : null}

      {facts.checks.length > 0 ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm" aria-labelledby="appraisal-spec-heading">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="appraisal-spec-heading" className="text-lead font-semibold text-foreground">
              מפרט וגימור
            </h2>
            <p className="text-caption text-muted">? = לא צוין בשמאות</p>
          </div>
          <ul className="flex flex-wrap gap-2">
            {facts.checks.map((check) => (
              <CheckPill key={`${check.group ?? "other"}-${check.label}`} check={check} />
            ))}
          </ul>
        </section>
      ) : null}

      {facts.extras.length > 0 ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm" aria-labelledby="appraisal-extras-heading">
          <h2 id="appraisal-extras-heading" className="mb-1 text-lead font-semibold text-foreground">
            פרטים נוספים
          </h2>
          <dl>
            {facts.extras.map((extra) => (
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
      ) : null}
    </>
  );
}

function PillGroup({ title, pills }: { title: string; pills: string[] }) {
  return (
    <div>
      <h3 className="mb-2 text-h3 text-foreground">{title}</h3>
      <ul className="flex flex-wrap gap-2">
        {pills.map((pill) => (
          <li
            key={pill}
            className="inline-flex items-center rounded-full border border-border px-3 py-1.5 text-chip text-foreground"
          >
            {pill}
          </li>
        ))}
      </ul>
    </div>
  );
}

function CheckPill({ check }: { check: AppraisalCheck }) {
  if (check.status === "yes") {
    return (
      <li className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-chip text-foreground">
        <CheckIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="sr-only">יש: </span>
        {check.label}
      </li>
    );
  }
  if (check.status === "no") {
    return (
      <li className="inline-flex items-center gap-1.5 rounded-full border border-secondary bg-secondary px-3 py-1.5 text-chip text-muted">
        <CloseIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="sr-only">אין: </span>
        <span className="line-through">{check.label}</span>
      </li>
    );
  }
  return (
    <li className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-input px-3 py-1.5 text-chip text-muted">
      <span className="font-bold" aria-hidden>
        ?
      </span>
      <span className="sr-only">לא צוין: </span>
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
