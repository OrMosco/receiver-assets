"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { subscribeAction } from "@/app/alerts/actions";
import { areaOptionLabel, propertyTypeLabel } from "@/lib/labels";
import { compareAreas } from "@/lib/query";
import { propertyTypes, type Area } from "@/lib/types";
import { initialSubscribeState, type SubscribeField } from "@/lib/validate";

const fieldClass =
  "h-9 w-full rounded-md border bg-background px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20";

export function AlertForm({ areas }: { areas: Area[] }) {
  const [state, formAction, pending] = useActionState(subscribeAction, initialSubscribeState);
  const sortedAreas = [...areas].sort(compareAreas);

  if (state.status === "success") {
    const areasLabel = state.areaCount === 1 ? "אזור אחד" : `${state.areaCount ?? 0} אזורים`;
    return (
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm" role="status">
        <h2 className="text-2xl font-bold text-brand-strong">נרשמת להתראות</h2>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          {state.name}, נשלח עדכון אל {state.email} כשמכרז מתאים יפורסם. ההרשמה כוללת {areasLabel}.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex h-9 w-full items-center justify-center rounded-md bg-brand text-sm font-medium text-white shadow hover:bg-brand-hover"
        >
          למכרזים הפעילים
        </Link>
      </div>
    );
  }

  const errors = state.fieldErrors;

  return (
    <form
      action={formAction}
      className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-sm"
      aria-busy={pending}
      noValidate
    >
      {state.message ? (
        <p role="alert" className="rounded-md border border-destructive/30 bg-background px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <Field label="שם מלא" name="name" error={errors.name}>
        <input
          id="name"
          name="name"
          type="text"
          autoComplete="name"
          required
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "name-error" : undefined}
          className={controlClass(Boolean(errors.name))}
        />
      </Field>

      <Field label="אימייל" name="email" error={errors.email}>
        <input
          id="email"
          name="email"
          type="email"
          dir="ltr"
          autoComplete="email"
          inputMode="email"
          required
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "email-error" : undefined}
          className={`${controlClass(Boolean(errors.email))} text-start`}
        />
      </Field>

      <Field label="טלפון" name="phone" error={errors.phone}>
        <input
          id="phone"
          name="phone"
          type="tel"
          dir="ltr"
          autoComplete="tel"
          inputMode="tel"
          placeholder="052-0000000"
          required
          aria-invalid={Boolean(errors.phone)}
          aria-describedby={errors.phone ? "phone-error" : undefined}
          className={`${controlClass(Boolean(errors.phone))} text-start`}
        />
      </Field>

      <fieldset>
        <legend className="text-xs font-medium tracking-wide text-muted-foreground uppercase">אזורים</legend>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">אפשר לבחור יותר מאזור אחד.</p>
        <div className="mt-2 rounded-lg border border-border px-3 py-1.5">
          {sortedAreas.map((area) => (
            <label key={area.id} className="flex items-center gap-3 py-2 text-sm">
              <input
                type="checkbox"
                name="areaIds"
                value={area.id}
                className="h-4 w-4 shrink-0 rounded-sm border border-input accent-brand"
              />
              <span>{areaOptionLabel(area)}</span>
            </label>
          ))}
        </div>
        <FieldError name="areaIds" error={errors.areaIds} />
      </fieldset>

      <Field label="סוג נכס" name="propertyType" error={errors.propertyType} hint="רשות. בלי בחירה, כל הסוגים.">
        <select
          id="propertyType"
          name="propertyType"
          defaultValue=""
          aria-invalid={Boolean(errors.propertyType)}
          aria-describedby={errors.propertyType ? "propertyType-error" : undefined}
          className={controlClass(Boolean(errors.propertyType))}
        >
          <option value="">כל הסוגים</option>
          {propertyTypes.map((type) => (
            <option key={type} value={type}>
              {propertyTypeLabel(type)}
            </option>
          ))}
        </select>
      </Field>

      <fieldset>
        <legend className="text-xs font-medium tracking-wide text-muted-foreground uppercase">טווח מחיר</legend>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          רשות. הסינון הוא לפי מחיר המינימום של המכרז, בשקלים.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="block text-xs text-muted-foreground" htmlFor="minPrice">
            ממחיר
            <input
              id="minPrice"
              name="minPrice"
              inputMode="decimal"
              dir="ltr"
              aria-invalid={Boolean(errors.minPrice)}
              aria-describedby={errors.minPrice ? "minPrice-error" : undefined}
              className={`${controlClass(Boolean(errors.minPrice))} mt-1 text-start`}
            />
          </label>
          <label className="block text-xs text-muted-foreground" htmlFor="maxPrice">
            עד מחיר
            <input
              id="maxPrice"
              name="maxPrice"
              inputMode="decimal"
              dir="ltr"
              aria-invalid={Boolean(errors.maxPrice)}
              aria-describedby={errors.maxPrice ? "maxPrice-error" : undefined}
              className={`${controlClass(Boolean(errors.maxPrice))} mt-1 text-start`}
            />
          </label>
        </div>
        <FieldError name="minPrice" error={errors.minPrice} />
        <FieldError name="maxPrice" error={errors.maxPrice} />
      </fieldset>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-9 w-full items-center justify-center rounded-md bg-brand text-sm font-medium text-white shadow hover:bg-brand-hover disabled:opacity-60"
      >
        {pending ? "שולחים…" : "הרשמה להתראות"}
      </button>
    </form>
  );
}

function controlClass(invalid: boolean): string {
  return `${fieldClass} ${invalid ? "border-destructive" : "border-border"}`;
}

function Field({
  label,
  name,
  error,
  hint,
  children,
}: {
  label: string;
  name: SubscribeField;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium text-foreground">
        {label}
      </label>
      {hint ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{hint}</p> : null}
      <div className="mt-2">{children}</div>
      <FieldError name={name} error={error} />
    </div>
  );
}

function FieldError({ name, error }: { name: SubscribeField; error?: string }) {
  if (!error) return null;
  return (
    <p id={`${name}-error`} role="alert" className="mt-1 text-sm text-destructive">
      {error}
    </p>
  );
}
