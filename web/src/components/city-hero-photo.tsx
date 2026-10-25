"use client";

import Image from "next/image";
import { useState } from "react";
import { cityImage } from "@/lib/city-images";

/** Detail-page hero only. Feed cards do not use this. */
export function CityHeroPhoto({ city }: { city: string }) {
  const photo = cityImage(city);
  const [strong, setStrong] = useState(false);
  if (!photo) return null;
  const label = `צילום: ${photo.author}, ויקימדיה קומונס`;
  return (
    <button
      type="button"
      aria-pressed={strong}
      onClick={() => setStrong((open) => !open)}
      className="group absolute inset-0 block w-full cursor-pointer border-0 bg-transparent p-0 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Image
        src={photo.src}
        alt={`תמונה להמחשה: ${photo.city}`}
        fill
        sizes="(min-width: 768px) 75rem, 100vw"
        className="object-cover"
      />
      <span
        className={`pointer-events-none absolute bottom-1 start-2 z-20 max-w-11/12 truncate text-credit text-photo-credit edge-photo-credit group-hover:text-primary-foreground group-focus-visible:text-primary-foreground ${
          strong ? "text-primary-foreground" : ""
        }`}
      >
        {label}
      </span>
    </button>
  );
}
