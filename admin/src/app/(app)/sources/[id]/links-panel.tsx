"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { findProperties, linkProperty, unlinkProperty } from "@/app/actions";
import { buttonClass, cardClass, chipClass, inputClass } from "@/components/ui";
import { formatDate, propertyStatusLabels, propertyTypeLabels } from "@/lib/labels";
import type { PropertyMatch, SourceLink } from "@/lib/sources";

export function LinksPanel({
  sourceId,
  links,
  archived,
}: {
  sourceId: string;
  links: SourceLink[];
  archived: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [adText, setAdText] = useState("");
  const [matches, setMatches] = useState<PropertyMatch[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const linkedIds = new Set(links.map((link) => link.property_id));

  function search(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      setMatches(await findProperties(query));
    });
  }

  function link(propertyId: string) {
    setMessage(null);
    startTransition(async () => {
      const result = await linkProperty(sourceId, propertyId, adText);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setAdText("");
      router.refresh();
    });
  }

  function unlink(linkId: string) {
    setMessage(null);
    startTransition(async () => {
      const result = await unlinkProperty(sourceId, linkId);
      if (!result.ok) setMessage(result.message);
      else router.refresh();
    });
  }

  return (
    <section className={`${cardClass} space-y-3 p-4`} aria-label="נכסים מקושרים">
      <h2 className="text-h2 text-title">נכסים מהמודעה ({links.length})</h2>

      {links.length === 0 ? (
        <p className="text-body text-muted">המודעה עוד לא מקושרת לאף נכס.</p>
      ) : (
        <ul className="divide-y divide-border">
          {links.map((link) => (
            <li key={link.link_id} className="flex items-start gap-3 py-2">
              <div className="flex-1">
                <p className="text-type-title">
                  {link.address}, {link.city}
                </p>
                <p className="text-meta text-muted">
                  {propertyTypeLabels[link.property_type] ?? link.property_type} · {link.law_firm} · מכירה{" "}
                  {formatDate(link.auction_at)}
                </p>
                {link.ad_text ? <p className="mt-1 text-body-sm">{link.ad_text}</p> : null}
              </div>
              <span className={chipClass}>{propertyStatusLabels[link.status] ?? link.status}</span>
              <button
                type="button"
                disabled={pending}
                onClick={() => unlink(link.link_id)}
                className="text-body text-muted underline hover:text-destructive"
              >
                ביטול קישור
              </button>
            </li>
          ))}
        </ul>
      )}

      {archived ? null : (
        <div className="space-y-2 border-t border-border pt-3">
          <form onSubmit={search} className="flex gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="כתובת, עיר, משרד או גוש"
              aria-label="חיפוש נכס לקישור"
              className={inputClass}
            />
            <button type="submit" disabled={pending} className={buttonClass.secondary}>
              חיפוש
            </button>
          </form>
          <input
            value={adText}
            onChange={(event) => setAdText(event.target.value)}
            placeholder="טקסט המודעה של הנכס הזה (רשות, כשיש כמה מודעות בעמוד)"
            aria-label="טקסט המודעה לנכס"
            className={inputClass}
          />
          {matches !== null && matches.length === 0 ? (
            <p className="text-body text-muted">לא נמצאו נכסים.</p>
          ) : null}
          {matches && matches.length > 0 ? (
            <ul className="max-h-80 divide-y divide-border overflow-y-auto">
              {matches.map((match) => (
                <li key={match.id} className="flex items-center gap-3 py-2">
                  <div className="flex-1">
                    <p className="text-body">
                      {match.address}, {match.city}
                    </p>
                    <p className="text-meta text-muted">
                      {propertyStatusLabels[match.status] ?? match.status}
                      {match.is_archived ? " · בארכיון" : ""} · {match.law_firm}
                      {match.gush ? ` · גוש ${match.gush}` : ""}
                      {match.helka ? ` חלקה ${match.helka}` : ""}
                    </p>
                  </div>
                  {linkedIds.has(match.id) ? (
                    <span className="text-meta text-muted">מקושר</span>
                  ) : (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => link(match.id)}
                      className={buttonClass.primary}
                    >
                      קישור
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}

      {message ? <p className="text-body text-destructive">{message}</p> : null}
    </section>
  );
}
