"use client";

import { useActionState } from "react";
import { updateSource, type ActionResult } from "@/app/actions";
import { buttonClass, cardClass, inputClass, labelClass, textareaClass } from "@/components/ui";
import { sourceTypeLabels, sourceTypes } from "@/lib/labels";
import type { SourceDocument } from "@/lib/sources";

export function MetadataForm({ source }: { source: SourceDocument }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateSource, null);

  return (
    <form action={action} className={`${cardClass} space-y-3 p-4`}>
      <h2 className="text-h2 text-title">פרטי המקור</h2>
      <input type="hidden" name="id" value={source.id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="source_type" className={labelClass}>
            מקור
          </label>
          <select id="source_type" name="source_type" defaultValue={source.source_type} className={inputClass}>
            {sourceTypes.map((type) => (
              <option key={type} value={type}>
                {sourceTypeLabels[type]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="publication_name" className={labelClass}>
            עיתון או אתר
          </label>
          <input
            id="publication_name"
            name="publication_name"
            defaultValue={source.publication_name ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="published_on" className={labelClass}>
            תאריך פרסום
          </label>
          <input
            id="published_on"
            name="published_on"
            type="date"
            defaultValue={source.published_on ?? ""}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="page" className={labelClass}>
            עמוד
          </label>
          <input id="page" name="page" defaultValue={source.page ?? ""} className={inputClass} />
        </div>
      </div>
      <div>
        <label htmlFor="external_url" className={labelClass}>
          קישור
        </label>
        <input
          id="external_url"
          name="external_url"
          type="url"
          dir="ltr"
          defaultValue={source.external_url ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="raw_text" className={labelClass}>
          טקסט המודעה
        </label>
        <textarea id="raw_text" name="raw_text" defaultValue={source.raw_text ?? ""} className={textareaClass} />
      </div>
      <div>
        <label htmlFor="notes" className={labelClass}>
          הערות
        </label>
        <textarea id="notes" name="notes" defaultValue={source.notes ?? ""} className={textareaClass} />
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "שומר…" : "שמירה"}
        </button>
        {state?.ok ? <span className="text-body text-success">נשמר</span> : null}
        {state && !state.ok ? <span className="text-body text-destructive">{state.message}</span> : null}
      </div>
    </form>
  );
}
