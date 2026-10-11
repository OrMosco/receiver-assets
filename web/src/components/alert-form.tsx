"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { subscribeAction } from "@/app/alerts/actions";
import { areaOptionLabel, propertyTypeLabel } from "@/lib/labels";
import { propertyTypes, type Area } from "@/lib/types";
import { initialSubscribeState, type SubscribeField } from "@/lib/validate";

const fieldClass =
  "h-12 w-full rounded-lg border bg-card px-3 text-base text-ink outline-none focus:border-pine";

export function AlertForm({ areas }: { areas: Area[] }) {
  const [state, formAction, pending] = useActionState(subscribeAction, initialSubscribeState);

  if (state.status === "success") {
    const areasLabel =
      state.areaCount === 1 ? "אזור אחד" : `${state.areaCount ?? 0} אזורים`;
    return (
      <div className="rounded-xl border border-line bg-card p-5" role="status">
        <h2 className="font-serif text-2xl text-ink">נרשמת להתראות</h2>
        <p className="mt-3 text-sm leading-6 text-muted">
          {state.name}, נשלח עדכון אל {state.email} כשמכרז מתאים יפורסם. ההרשמה כוללת{" "}
          {areasLabel}.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-lg bg-pine text-base font-medium text-white"
        >
          למכרזים הפעילים
        </Link>
      </div>
    );
  }

  const errors = state.fieldErrors;

  return (
    <form action={formAction} className="space-y-5" aria-busy={pending} noValidate>
      {state.message ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-card px-3 py-2 text-sm text-danger">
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
        <legend className="text-sm font-medium text-ink">אזורים</legend>
        <p className="mt-1 text-xs leading-5 text-muted">אפשר לבחור יותר מאזור אחד.</p>
        <div className="mt-2 space-y-2">
          {areas.map((area) => (
            <label
              key={area.id}
              className="flex items-center gap-3 rounded-lg border border-line bg-card px-3 py-3 text-sm"
            >
              <input
                type="checkbox"
                name="areaIds"
                value={area.id}
                className="size-5 accent-pine"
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
        <legend className="text-sm font-medium text-ink">טווח מחיר</legend>
        <p className="mt-1 text-xs leading-5 text-muted">
          רשות. הסינון הוא לפי מחיר המינימום של המכרז, בשקלים.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="block text-xs text-muted" htmlFor="minPrice">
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
          <label className="block text-xs text-muted" htmlFor="maxPrice">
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
        className="inline-flex h-12 w-full items-center justify-center rounded-lg bg-pine text-base font-medium text-white disabled:opacity-60"
      >
        {pending ? "שולחים…" : "הרשמה להתראות"}
      </button>
    </form>
  );
}

function controlClass(invalid: boolean): string {
  return `${fieldClass} ${invalid ? "border-danger" : "border-line"}`;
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
      <label htmlFor={name} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {hint ? <p className="mt-1 text-xs leading-5 text-muted">{hint}</p> : null}
      <div className="mt-2">{children}</div>
      <FieldError name={name} error={error} />
    </div>
  );
}

function FieldError({ name, error }: { name: SubscribeField; error?: string }) {
  if (!error) return null;
  return (
    <p id={`${name}-error`} role="alert" className="mt-1 text-sm text-danger">
      {error}
    </p>
  );
}
