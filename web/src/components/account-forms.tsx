"use client";

import { useActionState, type ReactNode } from "react";
import { saveAlertsAction, saveProfileAction, type AccountFormState } from "@/app/account/actions";
import { Button } from "@/components/button";
import { areaOptionLabel } from "@/lib/labels";
import type { Area } from "@/lib/types";
import { alertFrequencies, alertFrequencyLabels, CONSENT_TEXT, type AlertFrequency } from "@/lib/validate";

const initial: AccountFormState = { status: "idle", fieldErrors: {} };
const fieldClass =
  "h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20";

export function ProfileForm({ fullName, phone }: { fullName: string | null; phone: string | null }) {
  const [state, action, pending] = useActionState(saveProfileAction, initial);
  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      <Status state={state} />
      <Labeled id="fullName" label="שם" error={state.fieldErrors.fullName}>
        <input id="fullName" name="fullName" autoComplete="name" defaultValue={fullName ?? ""} className={fieldClass} />
      </Labeled>
      <Labeled id="phone" label="טלפון" hint="רשות." error={state.fieldErrors.phone}>
        <input
          id="phone"
          name="phone"
          type="tel"
          dir="ltr"
          autoComplete="tel"
          inputMode="tel"
          placeholder="052-0000000"
          defaultValue={phone ?? ""}
          className={`${fieldClass} text-start`}
        />
      </Labeled>
      <Button type="submit" disabled={pending} className="px-5">
        {pending ? "שומרים…" : "שמירה"}
      </Button>
    </form>
  );
}

export type CurrentAlerts = {
  active: boolean;
  frequency: AlertFrequency;
  areaIds: string[];
};

export function AlertsForm({ areas, current }: { areas: readonly Area[]; current: CurrentAlerts | null }) {
  const [state, action, pending] = useActionState(saveAlertsAction, initial);
  // After a failed submit React resets the form; these defaults put the choices back.
  const echo = state.status === "error" ? state.values : undefined;
  const chosen = new Set(echo?.areaIds ?? current?.areaIds ?? []);
  const frequencyDefault = echo?.frequency || current?.frequency || "immediate";
  const consentDefault = echo ? echo.consent : (current?.active ?? false);
  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      <Status state={state} saved="ההתראות נשמרו. לא צריך אישור במייל: הכתובת כבר אומתה בהתחברות." />
      <fieldset>
        <legend className="text-sm font-medium text-foreground">ערים ואזורים</legend>
        <div className="mt-2 grid max-h-64 grid-cols-1 gap-x-4 overflow-y-auto rounded-lg border border-border px-3 py-1.5 sm:grid-cols-2">
          {areas.map((area) => (
            <label key={area.id} className="flex items-center gap-3 py-1.5 text-sm">
              <input
                type="checkbox"
                name="areaIds"
                value={area.id}
                defaultChecked={chosen.has(area.id)}
                className="h-4 w-4 shrink-0 rounded-md border border-input accent-primary"
              />
              <span>{areaOptionLabel(area)}</span>
            </label>
          ))}
        </div>
        <FieldError id="areaIds" error={state.fieldErrors.areaIds} />
      </fieldset>
      <fieldset>
        <legend className="text-sm font-medium text-foreground">תדירות</legend>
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
                  defaultChecked={frequencyDefault === frequency}
                  className="h-4 w-4 shrink-0 accent-primary"
                />
                {alertFrequencyLabels[frequency].label}
              </span>
              <span className="text-xs leading-5 text-muted">{alertFrequencyLabels[frequency].hint}</span>
            </label>
          ))}
        </div>
        <FieldError id="frequency" error={state.fieldErrors.frequency} />
      </fieldset>
      <div>
        <label className="flex items-start gap-3 text-sm leading-6">
          <input
            type="checkbox"
            name="consent"
            value="yes"
            defaultChecked={consentDefault}
            className="mt-1 h-4 w-4 shrink-0 rounded-md border border-input accent-primary"
          />
          <span>{CONSENT_TEXT}</span>
        </label>
        <FieldError id="consent" error={state.fieldErrors.consent} />
      </div>
      <Button type="submit" disabled={pending} className="px-5">
        {pending ? "שומרים…" : current?.active ? "עדכון ההתראות" : "הפעלת התראות"}
      </Button>
    </form>
  );
}

function Status({ state, saved = "נשמר." }: { state: AccountFormState; saved?: string }) {
  if (state.status === "saved") {
    return (
      <p role="status" className="rounded-lg bg-tint px-3 py-2 text-sm text-title">
        {saved}
      </p>
    );
  }
  if (state.message) {
    return (
      <p role="alert" className="rounded-lg border border-destructive/30 px-3 py-2 text-sm text-destructive">
        {state.message}
      </p>
    );
  }
  return null;
}

function Labeled({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        {label}
      </label>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
      <div className="mt-2">{children}</div>
      <FieldError id={id} error={error} />
    </div>
  );
}

function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-destructive">
      {error}
    </p>
  );
}
