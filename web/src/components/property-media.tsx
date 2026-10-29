"use client";

import Image from "next/image";
import { useState } from "react";
import { cityImage } from "@/lib/city-images";
import type { PropertyType } from "@/lib/types";

const illustrativeLabel = "תמונה להמחשה של האזור";

export function PropertyMedia({
  imageUrl,
  illustrative,
  propertyType,
  alt,
  variant,
  city,
}: {
  imageUrl: string | null;
  illustrative: boolean;
  propertyType: PropertyType;
  alt: string;
  variant: "card" | "list" | "hero" | "showcase" | "side" | "frame";
  /** City default. Ignored when `imageUrl` loads, so a property photo can replace it later. */
  city?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(imageUrl) && !failed;
  const showcase = variant === "showcase";
  const side = variant === "side";
  const frame = variant === "frame";
  const cityPhoto = !showImage && (showcase || side || frame) ? cityImage(city) : null;

  return (
    <div
      className={`absolute inset-0 origin-center transition duration-300 ease-out motion-reduce:scale-100 motion-reduce:transform-none motion-reduce:transition-none motion-reduce:group-hover:scale-100 motion-reduce:group-has-focus-visible:scale-100 ${
        side || frame
          ? ""
          : showcase
            ? `group-hover:scale-105 group-has-focus-visible:scale-105${cityPhoto ? "" : " pb-10"}`
            : "bg-tint"
      }`}
    >
      {showImage ? (
        showcase || side ? (
          <div className="flex h-full w-full items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- listing photos are remote and optional; next/image would require a host allowlist before migration 007. */}
            <img
              src={imageUrl ?? undefined}
              alt={illustrative ? `${alt}. ${illustrativeLabel}` : alt}
              loading="lazy"
              decoding="async"
              onError={() => setFailed(true)}
              className={side ? "h-full w-full object-cover" : "h-art w-auto max-w-art object-contain drop-shadow-md"}
            />
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- listing photos are remote and optional; next/image would require a host allowlist before migration 007.
          <img
            src={imageUrl ?? undefined}
            alt={illustrative ? `${alt}. ${illustrativeLabel}` : alt}
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
        )
      ) : cityPhoto ? (
        <>
          <Image
            src={cityPhoto.src}
            alt={`תמונה להמחשה: ${cityPhoto.city}`}
            fill
            sizes={
              side
                ? "(max-width: 767px) 33vw, 240px"
                : frame
                  ? "(min-width: 1024px) 25vw, (min-width: 768px) 50vw, 100vw"
                  : "(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
            }
            className="object-cover"
          />
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-foreground/40 to-transparent ${
              side ? "h-10" : "h-16"
            }`}
          />
        </>
      ) : (
        <TypePlaceholder type={propertyType} floated={showcase || side} />
      )}
      {showImage && illustrative ? (
        <p
          className={`absolute inset-x-0 z-10 bg-title/95 text-center font-medium text-primary-foreground ${
            variant === "list"
              ? "bottom-0 px-1 py-1 text-micro leading-tight"
              : showcase
                ? "bottom-14 px-3 py-1.5 text-label"
                : "bottom-0 px-3 py-1.5 text-label"
          }`}
        >
          {illustrativeLabel}
        </p>
      ) : null}
    </div>
  );
}

function TypePlaceholder({ type, floated = false }: { type: PropertyType; floated?: boolean }) {
  return (
    <div className="flex h-full w-full items-center justify-center text-primary" aria-hidden>
      <svg viewBox="0 0 160 120" className={`h-art w-auto max-w-art ${floated ? "drop-shadow-md" : ""}`} fill="none">
        {type === "house" ? <HouseArt /> : null}
        {type === "plot" ? <PlotArt /> : null}
        {type === "commercial" ? <CommercialArt /> : null}
        {type === "other" ? <OtherArt /> : null}
        {type === "apartment" ? <ApartmentArt /> : null}
      </svg>
    </div>
  );
}

function ApartmentArt() {
  return (
    <>
      <rect x="38" y="18" width="84" height="86" rx="4" stroke="currentColor" strokeWidth="2.5" />
      <path d="M38 40h84M38 62h84M38 84h84M66 18v86M94 18v86" stroke="currentColor" strokeWidth="2" />
      <rect x="72" y="88" width="16" height="16" rx="1" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="2" />
    </>
  );
}

function HouseArt() {
  return (
    <>
      <path d="M28 56 80 22l52 34" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M40 52v48h80V52" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
      <rect x="70" y="72" width="20" height="28" rx="1" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="2" />
      <rect x="48" y="64" width="14" height="12" rx="1" stroke="currentColor" strokeWidth="2" />
      <rect x="98" y="64" width="14" height="12" rx="1" stroke="currentColor" strokeWidth="2" />
    </>
  );
}

function PlotArt() {
  return (
    <>
      <path d="M24 78 48 36l44 10 36 18-18 28-62 12Z" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M48 36 62 70l44 18M92 46l-12 42" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="118" cy="34" r="8" stroke="currentColor" strokeWidth="2" />
      <path d="M118 42v16" stroke="currentColor" strokeWidth="2" />
    </>
  );
}

function CommercialArt() {
  return (
    <>
      <rect x="22" y="36" width="116" height="64" rx="3" stroke="currentColor" strokeWidth="2.5" />
      <path d="M22 56h116" stroke="currentColor" strokeWidth="2" />
      <path d="M34 36c8 14 20 14 28 0M70 36c8 14 20 14 28 0M98 36c6 14 16 14 24 0" stroke="currentColor" strokeWidth="2" />
      <rect x="68" y="68" width="24" height="32" rx="1" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="2" />
      <rect x="36" y="66" width="18" height="14" rx="1" stroke="currentColor" strokeWidth="2" />
      <rect x="106" y="66" width="18" height="14" rx="1" stroke="currentColor" strokeWidth="2" />
    </>
  );
}

function OtherArt() {
  return (
    <>
      <rect x="46" y="28" width="68" height="72" rx="4" stroke="currentColor" strokeWidth="2.5" />
      <path d="M58 48h16M86 48h16M58 66h16M86 66h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="80" cy="88" r="5" stroke="currentColor" strokeWidth="2" />
    </>
  );
}
