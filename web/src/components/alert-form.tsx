"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { subscribeAction } from "@/app/alerts/actions";
import { AlertRegionPicker } from "@/components/alert-region-picker";
import { Button, buttonClass } from "@/components/button";
import { emptyRegionAlertSelection, stageRegionAlertSelection, type RegionAlertSelection } from "@/lib/regions/alerts";
import { areaOptionLabel, propertyTypeLabel } from "@/lib/labels";
import { compareAreas } from "@/lib/query";
import { propertyTypes, type Area } from "@/lib/types";
import {
  alertFrequencies,
  alertFrequencyLabels,
  CONSENT_TEXT,
  HONEYPOT_FIELD,
  initialSubscribeState,
  type SubscribeField,
} from "@/lib/validate";

const fieldClass =
  "h-9 w-full rounded-lg border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20";

export function AlertForm({ areas }: { areas: Area[] }) {
  const [state, formAction, pending] = useActionState(subscribeAction, initialSubscribeState);
  const [regionSelection, setRegionSelection] = useState<RegionAlertSelection>(emptyRegionAlertSelection);
  const sortedAreas = [...areas].sort(compareAreas);

  function submitForm(formData: FormData) {
    const staged = stageRegionAlertSelection(regionSelection);
    for (const id of staged.regionIds) formData.append("regionIds", id);
    for (const id of staged.municipalityIds) formData.append("municipalityIds", id);
    for (const [municipalityId, regionId] of Object.entries(staged.municipalityRegions)) {
      formData.append("municipalityRegions", `${municipalityId}:${regionId}`);
    }
    return formAction(formData);
  }

  if (state.status === "success") {
    const areasLabel = state.areaCount === 1 ? "אזור אחד" : `${state.areaCount ?? 0} אזורים`;
    return (
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm" role="status">
        <h2 className="text-heading font-bold text-title">ההרשמה נשמרה</h2>
        <p className="mt-3 text-sm leading-6 text-muted">
          שמרנו את ההרשמה של <span dir="ltr">{state.email}</span> ל{areasLabel}. לפני ההתראה הראשונה
          יישלח לכתובת הזו מייל לאישור. ההתראות יתחילו להגיע רק אחרי שתאשרו.
        </p>
        <Link
          href="/"
          className={`mt-5 ${buttonClass("primary", "w-full px-4")}`}
        >
          לנכסים הפעילים
        </Link>
      </div>
    );
  }

  const errors = state.fieldErrors;
  // React resets a form after its action; these defaults put the typed values back.
  const values = state.values;
  const chosenAreas = new Set(values?.areaIds ?? []);

  return (
    <form
      action={submitForm}
      className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-sm"
      aria-busy={pending}
      noValidate
    >
      {state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-surface px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <Field label="אימייל" name="email" error={errors.email}>
        <input
          id="email"
          name="email"
          defaultValue={values?.email}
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

      <Field label="שם" name="name" error={errors.name} hint="רשות.">
        <input
          id="name"
          name="name"
          defaultValue={values?.name}
          type="text"
          autoComplete="name"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "name-error" : undefined}
          className={controlClass(Boolean(errors.name))}
        />
      </Field>

      {/* Spam trap: hidden from people and from screen readers. Bots fill it in. */}
      <div aria-hidden="true" className="sr-only">
        <label htmlFor={HONEYPOT_FIELD}>אתר אינטרנט</label>
        <input id={HONEYPOT_FIELD} name={HONEYPOT_FIELD} type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <fieldset>
        <legend className="text-label tracking-wide text-muted uppercase">ערים ואזורים</legend>
        <p className="mt-1 text-xs leading-5 text-muted">
          נשלח מייל כשמתפרסם נכס חדש באזור שבחרתם. עיר כוללת את כל השכונות שלה.
        </p>
        <div className="mt-2 rounded-lg border border-border px-3 py-1.5">
          {sortedAreas.map((area) => (
            <label key={area.id} className="flex items-center gap-3 py-2 text-sm">
              <input
                type="checkbox"
                name="areaIds"
                value={area.id}
                defaultChecked={chosenAreas.has(area.id)}
                className="h-4 w-4 shrink-0 rounded-md border border-input accent-primary"
              />
              <span>{areaOptionLabel(area)}</span>
            </label>
          ))}
        </div>
        <FieldError name="areaIds" error={errors.areaIds} />
      </fieldset>

      <AlertRegionPicker
        selection={regionSelection}
        onChange={setRegionSelection}
        error={errors.regionIds ?? errors.municipalityIds}
      />

      <fieldset>
        <legend className="text-label tracking-wide text-muted uppercase">תדירות</legend>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {alertFrequencies.map((frequency) => (
            <label
              key={frequency}
              className="flex cursor-pointer flex-col gap-1 rounded-lg border border-border p-3 text-sm has-checked:border-primary has-checked:bg-tint"
            >
              <span className="flex items-center gap-2 font-medium text-foreground">
                <input
                  type="radio"
                  name="frequency"
                  value={frequency}
                  defaultChecked={(values?.frequency || "immediate") === frequency}
                  className="h-4 w-4 shrink-0 accent-primary"
                />
                {alertFrequencyLabels[frequency].label}
              </span>
              <span className="text-xs leading-5 text-muted">{alertFrequencyLabels[frequency].hint}</span>
            </label>
          ))}
        </div>
        <FieldError name="frequency" error={errors.frequency} />
      </fieldset>

      <Field label="סוג נכס" name="propertyType" error={errors.propertyType} hint="רשות. בלי בחירה, כל הסוגים.">
        <select
          id="propertyType"
          name="propertyType"
          defaultValue={values?.propertyType ?? ""}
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
        <legend className="text-label tracking-wide text-muted uppercase">טווח מחיר</legend>
        <p className="mt-1 text-xs leading-5 text-muted">
          רשות. הסינון הוא לפי מחיר המינימום של המכרז, בשקלים.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="block text-xs text-muted" htmlFor="minPrice">
            ממחיר
            <input
              id="minPrice"
              name="minPrice"
              defaultValue={values?.minPrice}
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
              defaultValue={values?.maxPrice}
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

      <div>
        <label className="flex items-start gap-3 text-sm leading-6">
          <input
            type="checkbox"
            name="consent"
            value="yes"
            defaultChecked={values?.consent ?? false}
            required
            aria-invalid={Boolean(errors.consent)}
            aria-describedby={errors.consent ? "consent-error" : undefined}
            className="mt-1 h-4 w-4 shrink-0 rounded-md border border-input accent-primary"
          />
          <span>{CONSENT_TEXT}</span>
        </label>
        <FieldError name="consent" error={errors.consent} />
      </div>

      <Button type="submit" disabled={pending} className="w-full px-4">
        {pending ? "שולחים…" : "הרשמה להתראות"}
      </Button>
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
      {hint ? <p className="mt-1 text-xs leading-5 text-muted">{hint}</p> : null}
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
