"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/button";
import { CloseIcon } from "@/components/icons";
import { PropertyCard } from "@/components/property-card";
import { saleKindLabel, type MapListing } from "@/lib/map/listings";

export function PropertySheet({
  property,
  onClose,
}: {
  property: MapListing;
  onClose: () => void;
}) {
  const titleId = useId();
  const closeId = useId();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const label = saleKindLabel(property.sale_kind);

  useEffect(() => {
    document.getElementById(closeId)?.focus();
  }, [closeId]);

  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [property.id]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-10 z-30 px-4">
      <div
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        className="pointer-events-auto mx-auto flex max-h-sheet w-full max-w-lg flex-col"
      >
        <div className="mb-2 flex items-center justify-end">
          <Button
            id={closeId}
            variant="secondary"
            className="w-9 px-0"
            aria-label="סגירה"
            onClick={onClose}
          >
            <CloseIcon />
          </Button>
        </div>
        <h2 id={titleId} className="sr-only">
          {label}, {property.city}, {property.address}
        </h2>
        <p className="sr-only" aria-live="polite">
          נבחר {label}: {property.city}, {property.address}
        </p>
        <div ref={scrollerRef} className="min-h-0 overflow-y-auto overscroll-contain">
          <PropertyCard
            property={property}
            layout="cards"
            saleLabel={label}
            detailsHref={`/mock/map/${property.id}`}
          />
        </div>
      </div>
    </div>
  );
}
