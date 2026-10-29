"use client";

import { useActionState, useState } from "react";
import { archiveSource, type ActionResult } from "@/app/actions";
import { buttonClass, inputClass, labelClass } from "@/components/ui";

export function ArchiveForm({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(archiveSource, null);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass.danger}>
        העברה לארכיון
      </button>
    );
  }

  return (
    <form action={action} className="space-y-2 rounded-lg border border-destructive p-4">
      <input type="hidden" name="id" value={id} />
      <label htmlFor="reason" className={labelClass}>
        סיבה (למשל: כפילות, לא מודעת כינוס)
      </label>
      <input id="reason" name="reason" required className={inputClass} />
      <p className="text-meta text-muted">המודעה לא נמחקת. היא יורדת מהרשימה ונשמרת בארכיון.</p>
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={buttonClass.danger}>
          {pending ? "מעביר…" : "אישור ארכוב"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass.secondary}>
          ביטול
        </button>
      </div>
      {state && !state.ok ? <p className="text-body text-destructive">{state.message}</p> : null}
    </form>
  );
}
