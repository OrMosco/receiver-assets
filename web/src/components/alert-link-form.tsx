"use client";

import Link from "next/link";
import { useActionState } from "react";
import { confirmAction, unsubscribeAction } from "@/app/alerts/actions";
import { Button, buttonClass } from "@/components/button";
import { initialLinkState } from "@/lib/validate";

const copy = {
  confirm: {
    action: confirmAction,
    button: "אישור ההרשמה",
    pending: "מאשרים…",
    done: "הכתובת אושרה. מעכשיו נשלח מייל כשמתפרסם נכס חדש באזורים שבחרתם.",
    invalid: "הקישור אינו תקף או שכבר נעשה בו שימוש. אם עברו יותר משבעה ימים, הירשמו שוב.",
  },
  unsubscribe: {
    action: unsubscribeAction,
    button: "הסרה מההתראות",
    pending: "מסירים…",
    done: "הוסרת מההתראות. לא יישלחו אליך עוד מיילים על נכסים חדשים.",
    invalid: "הקישור אינו תקף. אם הוא הגיע במייל מאיתנו, כתבו לנו ונסיר אתכם ידנית.",
  },
} as const;

/** One button that spends the token from the email link. */
export function AlertLinkForm({ kind, token }: { kind: keyof typeof copy; token: string }) {
  const text = copy[kind];
  const [state, formAction, pending] = useActionState(text.action, initialLinkState);

  if (state.status === "done" || state.status === "invalid") {
    return (
      <div className="space-y-5" role="status">
        <p className="text-sm leading-6 text-foreground">{state.status === "done" ? text.done : text.invalid}</p>
        <Link href="/" className={buttonClass("primary", "w-full px-4")}>
          לנכסים הפעילים
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4" aria-busy={pending}>
      <input type="hidden" name="token" value={token} />
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-destructive">
          משהו השתבש. נסו שוב בעוד רגע.
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="w-full px-4">
        {pending ? text.pending : text.button}
      </Button>
    </form>
  );
}
