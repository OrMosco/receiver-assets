"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { buttonClass, cardClass, inputClass, labelClass, textareaClass } from "@/components/ui";
import { ACCEPT, formatBytes, mimeFromFile, storagePathFor, toHex, validateFile, type AllowedMime } from "@/lib/files";
import { sourceTypeLabels, sourceTypes, type SourceType } from "@/lib/labels";
import { createClient } from "@/lib/supabase/browser";

type Mode = "file" | "text";
type Status =
  | { kind: "idle" }
  | { kind: "working"; step: string }
  | { kind: "error"; message: string }
  | { kind: "duplicate"; id: string };

export function UploadForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("file");
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const sourceType = value("source_type") as SourceType;
    const supabase = createClient();

    const metadata = {
      p_source_type: sourceType,
      p_publication_name: value("publication_name") || null,
      p_published_on: value("published_on") || null,
      p_page: value("page") || null,
      p_external_url: value("external_url") || null,
      p_raw_text: value("raw_text") || null,
      p_notes: value("notes") || null,
    };

    if (mode === "text") {
      if (!metadata.p_raw_text && !metadata.p_external_url) {
        setStatus({ kind: "error", message: "צריך טקסט של המודעה או קישור אליה." });
        return;
      }
      setStatus({ kind: "working", step: "שומר…" });
      const { data, error } = await supabase.rpc("register_source_document", metadata);
      if (error) {
        setStatus({ kind: "error", message: "השמירה נכשלה. בדקו את הקישור והשדות." });
        return;
      }
      router.push(`/sources/${(data as { id: string }[])[0].id}`);
      return;
    }

    if (!file) {
      setStatus({ kind: "error", message: "בחרו קובץ." });
      return;
    }
    const invalid = validateFile(file);
    if (invalid) {
      setStatus({ kind: "error", message: invalid });
      return;
    }
    const mime = mimeFromFile(file.name, file.type) as AllowedMime;

    setStatus({ kind: "working", step: "מחשב טביעת קובץ…" });
    const sha256 = toHex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));

    const { data: existing } = await supabase
      .from("source_documents")
      .select("id")
      .eq("sha256", sha256)
      .maybeSingle();
    if (existing) {
      setStatus({ kind: "duplicate", id: existing.id as string });
      return;
    }

    setStatus({ kind: "working", step: "מעלה…" });
    const path = storagePathFor(sha256, mime, new Date());
    const { error: uploadError } = await supabase.storage
      .from("ad-sources")
      .upload(path, file, { contentType: mime, upsert: false });
    // A retry after a failed save finds the object already there. That is fine: same hash, same file.
    if (uploadError && !/exists|duplicate/i.test(uploadError.message)) {
      setStatus({ kind: "error", message: "ההעלאה נכשלה. נסו שוב." });
      return;
    }

    setStatus({ kind: "working", step: "שומר…" });
    const { data, error } = await supabase.rpc("register_source_document", {
      ...metadata,
      p_storage_path: path,
      p_sha256: sha256,
      p_mime_type: mime,
      p_byte_size: file.size,
    });
    if (error) {
      setStatus({ kind: "error", message: "הקובץ עלה אבל השמירה נכשלה. נסו שוב, הקובץ לא יוכפל." });
      return;
    }
    router.push(`/sources/${(data as { id: string }[])[0].id}`);
  }

  const working = status.kind === "working";

  return (
    <form onSubmit={submit} className={`${cardClass} space-y-5 p-5`}>
      <div className="flex gap-2" role="tablist" aria-label="סוג תוכן">
        {(["file", "text"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={mode === option}
            onClick={() => setMode(option)}
            className={mode === option ? buttonClass.primary : buttonClass.secondary}
          >
            {option === "file" ? "קובץ (תמונה או PDF)" : "טקסט או קישור"}
          </button>
        ))}
      </div>

      {mode === "file" ? (
        <div>
          <label htmlFor="file" className={labelClass}>
            קובץ המודעה
          </label>
          <input
            id="file"
            type="file"
            accept={`${ACCEPT},.heic`}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            className="block w-full text-body file:me-3 file:rounded-lg file:border file:border-input file:bg-surface file:px-3 file:py-1.5"
          />
          <p className="mt-1 text-meta text-muted">
            {file ? `${file.name} · ${formatBytes(file.size)}` : "JPG, PNG, WEBP, HEIC או PDF, עד 20MB."}
          </p>
        </div>
      ) : (
        <>
          <div>
            <label htmlFor="raw_text" className={labelClass}>
              טקסט המודעה
            </label>
            <textarea id="raw_text" name="raw_text" className={textareaClass} />
          </div>
          <div>
            <label htmlFor="external_url" className={labelClass}>
              קישור
            </label>
            <input id="external_url" name="external_url" type="url" dir="ltr" className={inputClass} />
          </div>
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="source_type" className={labelClass}>
            מקור
          </label>
          <select id="source_type" name="source_type" defaultValue="newspaper_photo" className={inputClass}>
            {sourceTypes.map((type) => (
              <option key={type} value={type}>
                {sourceTypeLabels[type]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="publication_name" className={labelClass}>
            שם העיתון או האתר
          </label>
          <input id="publication_name" name="publication_name" placeholder="ישראל היום" className={inputClass} />
        </div>
        <div>
          <label htmlFor="published_on" className={labelClass}>
            תאריך פרסום
          </label>
          <input id="published_on" name="published_on" type="date" className={inputClass} />
        </div>
        <div>
          <label htmlFor="page" className={labelClass}>
            עמוד
          </label>
          <input id="page" name="page" className={inputClass} />
        </div>
      </div>

      <div>
        <label htmlFor="notes" className={labelClass}>
          הערות
        </label>
        <textarea id="notes" name="notes" className={textareaClass} />
      </div>

      {status.kind === "error" ? <p className="text-body text-destructive">{status.message}</p> : null}
      {status.kind === "duplicate" ? (
        <p className="text-body">
          הקובץ הזה כבר הועלה.{" "}
          <Link href={`/sources/${status.id}`} className="text-primary underline">
            למודעה הקיימת
          </Link>
        </p>
      ) : null}

      <button type="submit" disabled={working} className={buttonClass.primary}>
        {working ? status.step : "שמירה"}
      </button>
    </form>
  );
}
