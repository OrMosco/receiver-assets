"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { AuctionCountdownBadge } from "@/components/days-left-badge";
import { formatShekel, formatSqm } from "@/lib/format";
import { deadlineLabel, safeImageUrl } from "@/lib/site-chat/cards";
import type { ChatCard } from "@/lib/site-chat/inventory";

const illustrativeLabel = "תמונה להמחשה של האזור"; // same wording as PropertyMedia

export function PropertyResultCard({ card }: { card: ChatCard }) {
  const src = safeImageUrl(card.imageUrl);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = src && src !== failedUrl;
  const chips = [card.typeLabel || null, card.sizeSqm != null ? formatSqm(card.sizeSqm) : null, card.rooms != null ? `${card.rooms} חדרים` : null]
    .filter((chip): chip is string => Boolean(chip));
  const price = card.minPrice != null ? formatShekel(card.minPrice) : null;
  const when = deadlineLabel(card);
  const label = [card.city, card.address, ...chips, price, when].filter(Boolean).join(", ");

  return (
    <article className="relative overflow-hidden rounded-2xl bg-card text-card-foreground shadow">
      {showImage ? (
        <div className="relative aspect-photo overflow-hidden bg-media-gradient">
          <Image src={src} alt={card.title} fill sizes="(min-width: 40rem) 18rem, 16rem" className="object-cover" onError={() => setFailedUrl(src)} />
          <div className="pointer-events-none absolute inset-x-2 top-2 z-20 flex items-start justify-between gap-1">
            {card.imageIllustrative ? (
              <span className="rounded-lg bg-title/80 px-2 py-0.5 text-micro text-primary-foreground">{illustrativeLabel}</span>
            ) : <span />}
            {card.daysToAuction != null ? <AuctionCountdownBadge days={card.daysToAuction} dense /> : null}
          </div>
        </div>
      ) : null}
      <div className="space-y-1 p-3">
        {!showImage && card.daysToAuction != null ? <AuctionCountdownBadge days={card.daysToAuction} dense /> : null}
        <h3 className="truncate text-h3 text-foreground"><span className="font-bold">{card.city}</span></h3>
        <p className="truncate text-caption text-muted">{card.address}</p>
        {chips.length ? (
          <div className="flex flex-wrap gap-1">
            {chips.map((chip) => (
              <span key={chip} className="inline-flex h-6 items-center rounded-lg border border-border px-2 text-chip text-foreground">{chip}</span>
            ))}
          </div>
        ) : null}
        {price ? <p className="text-body font-bold text-foreground">מחיר מינימום {price}</p> : null}
        {when ? <p className={`text-meta ${card.deadline === "passed" ? "text-warning-text" : "text-muted"}`}>{when}</p> : null}
      </div>
      <Link href={card.url} aria-label={label}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" />
    </article>
  );
}
