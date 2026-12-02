"use client";

import { Button } from "@/components/button";
import { CloseIcon } from "@/components/icons";

/** Extra top padding so a fitted region stays clear of the chip under the basemap toggle. */
export const REGION_CHIP_CLEARANCE_PX = 48;

export function RegionChip({ name, onClear }: { name: string; onClear: () => void }) {
  if (!name) return null;
  return (
    <Button
      variant="primary"
      className="max-w-full px-3 shadow"
      onClick={onClear}
      aria-label={`${name}. הסרת סינון האזור`}
    >
      <span className="truncate">{name}</span>
      <CloseIcon />
    </Button>
  );
}
