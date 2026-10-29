"use client";

import Link from "next/link";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { BuildingIcon, ChevronIcon, MapPinIcon } from "@/components/icons";
import { PropertyMedia } from "@/components/property-media";
import { SaveHeart } from "@/components/save-heart";
import { cardSlides, type CardSlide } from "@/lib/card-slides";
import { cityImage } from "@/lib/city-images";
import type { PropertyListItem } from "@/lib/data/repository";
import { formatShekel, formatSqm } from "@/lib/format";
import { auctionCountdownLabel, propertyTypeLabel } from "@/lib/labels";
import { roomsFromName } from "@/lib/rooms";
import type { PropertyType } from "@/lib/types";

const SLIDE_MS = 1400;

export function FeaturePropertyCard({ property, href }: { property: PropertyListItem; href: string }) {
  const title = property.name ?? property.address;
  const photo = cityImage(property.city);
  const slides = cardSlides({
    title,
    imageUrls: property.image_url ? [property.image_url] : [],
    illustrative: property.image_is_illustrative,
    citySrc: photo?.src ?? null,
    cityLabel: photo?.city ?? null,
  });
  const facts = featureFacts(property);
  const [hovered, setHovered] = useState(false);

  return (
    <article
      className={`group relative flex aspect-card w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground transition-shadow duration-300 hover:shadow-xl focus-within:shadow-xl focus-within:ring-2 focus-within:ring-ring motion-reduce:transition-none ${hovered ? "shadow-xl" : ""}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <CardGallery
        slides={slides}
        propertyType={property.property_type}
        city={property.city}
        playing={hovered}
      />
      <SaveHeart id={property.id} className="top-3 left-3" />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 pt-1">
        <h2 className="truncate text-type-title text-foreground">{title}</h2>
        <p className="mt-0.5 flex min-w-0 items-center gap-1 text-meta leading-tight text-muted">
          <MapPinIcon className="size-3.75 shrink-0" />
          <span className="truncate">{property.address}</span>
        </p>
        <p className="mt-0.5 flex min-w-0 items-center gap-1 text-meta leading-tight text-foreground">
          <BuildingIcon className="h-4 w-4 shrink-0 text-muted" />
          <span className="truncate">{property.city}</span>
        </p>
        <hr className="my-0.5 border-0 border-t border-border" />
        <dl className="grid min-h-0 grid-cols-2 content-start gap-x-3 gap-y-0.5 overflow-hidden">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt className="truncate text-caption leading-tight text-muted">{fact.label}</dt>
              <dd className="truncate text-meta font-bold leading-tight text-foreground">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="shrink-0 bg-secondary px-3 py-1.5">
        <p className="truncate text-meta font-medium leading-tight text-foreground">
          {auctionCountdownLabel(property.days_to_auction)}
        </p>
      </div>
      <Link
        href={href}
        aria-label={`לפרטים, ${title}, ${property.city}, ${property.address}`}
        className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-none"
      />
    </article>
  );
}

function CardGallery({
  slides,
  propertyType,
  city,
  playing,
}: {
  slides: CardSlide[];
  propertyType: PropertyType;
  city: string;
  playing: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [wasPlaying, setWasPlaying] = useState(playing);
  const multiple = slides.length > 1;
  if (playing !== wasPlaying) {
    setWasPlaying(playing);
    if (!playing) setIndex(0);
  }
  const active = multiple ? index % slides.length : 0;

  useEffect(() => {
    if (!playing || !multiple) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [multiple, playing, slides.length]);

  function step(delta: number, event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIndex((current) => (current + delta + slides.length) % slides.length);
  }

  return (
    <div className="relative aspect-photo w-full shrink-0 overflow-hidden bg-media-gradient">
      {slides.map((slide, slideIndex) => (
        <div
          key={slide.key}
          className={slideIndex === active ? "absolute inset-0" : "absolute inset-0 hidden"}
          aria-hidden={slideIndex === active ? undefined : true}
        >
          <PropertyMedia
            imageUrl={slide.kind === "photo" ? slide.src : null}
            illustrative={slide.kind === "photo" ? slide.illustrative : false}
            propertyType={propertyType}
            alt={slideIndex === active ? slide.alt : ""}
            variant="frame"
            city={city}
          />
        </div>
      ))}
      {multiple ? (
        <div className="pointer-events-none absolute inset-0 z-20 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 motion-reduce:transition-none">
          <GalleryButton
            label="התמונה הקודמת"
            className="start-2"
            onClick={(event) => step(-1, event)}
          >
            <ChevronIcon className="h-4 w-4" />
          </GalleryButton>
          <GalleryButton label="התמונה הבאה" className="end-2" onClick={(event) => step(1, event)}>
            <ChevronIcon className="h-4 w-4 rotate-180" />
          </GalleryButton>
          <div className="absolute inset-x-0 bottom-2 flex justify-center gap-1" aria-hidden>
            {slides.map((slide, slideIndex) => (
              <span
                key={slide.key}
                className={`h-1.5 w-1.5 rounded-full ${slideIndex === active ? "bg-primary-foreground" : "bg-primary-foreground/60"}`}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function GalleryButton({
  label,
  className,
  onClick,
  children,
}: {
  label: string;
  className: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`pointer-events-none absolute top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-card/90 text-title shadow-sm group-hover:pointer-events-auto group-focus-within:pointer-events-auto focus-visible:pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}
    >
      {children}
    </button>
  );
}

function featureFacts(property: PropertyListItem): { label: string; value: string }[] {
  const facts: { label: string; value: string }[] = [
    { label: "סוג", value: propertyTypeLabel(property.property_type) },
  ];
  const rooms = roomsCount(property.rooms, property.name);
  if (rooms) facts.push({ label: "חדרים", value: rooms });
  if (property.size_sqm) facts.push({ label: "שטח", value: formatSqm(property.size_sqm) });
  if (property.min_price !== null) facts.push({ label: "מחיר מינימום", value: formatShekel(property.min_price) });
  const parcel = parcelValue(property.gush, property.helka, property.sub_helka);
  if (parcel) facts.push({ label: "גוש/חלקה", value: parcel });
  const firm = property.law_firm.trim();
  if (firm) facts.push({ label: "כונס", value: firm });
  return facts;
}

function roomsCount(rooms: number | null | undefined, name: string | null): string | null {
  if (rooms != null && Number.isFinite(rooms)) {
    const rounded = Math.round(rooms * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }
  const parsed = roomsFromName(name);
  if (!parsed) return null;
  return parsed.replace(/\s*חדרים$/, "");
}

function parcelValue(
  gush: number | null | undefined,
  helka: number | null | undefined,
  subHelka: number | null | undefined,
): string | null {
  if (gush == null || helka == null) return null;
  return subHelka != null ? `${gush}/${helka}/${subHelka}` : `${gush}/${helka}`;
}
