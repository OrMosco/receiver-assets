"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/button";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import {
  toggleMunicipalitySelection,
  toggleRegionSelection,
  type RegionAlertSelection,
} from "@/lib/regions/alerts";
import { municipalitiesForRegion } from "@/lib/regions/geo";
import { useMunicipalities, useRegions } from "@/lib/regions/use-region-data";
import { mapboxPublicToken } from "@/lib/map/token";

const RegionPickerMap = dynamic(
  () => import("@/components/map/region-picker-map").then((mod) => mod.RegionPickerMap),
  { ssr: false, loading: () => <MapPlaceholder layout="mini" reason="loading" /> },
);

export function AlertRegionPicker({
  selection,
  onChange,
  error,
}: {
  selection: RegionAlertSelection;
  onChange: (selection: RegionAlertSelection) => void;
  error?: string;
}) {
  const { regions, failed } = useRegions();
  const [mapOpen, setMapOpen] = useState(false);
  const [drillRegionId, setDrillRegionId] = useState<string | null>(null);
  const municipalityLoad = useMunicipalities(drillRegionId !== null);
  const token = mapboxPublicToken();
  const drilled = drillRegionId
    ? municipalitiesForRegionOrEmpty(municipalityLoad.municipalities, drillRegionId)
    : null;

  if (failed) return null;
  if (!regions) {
    return (
      <div aria-busy="true" className="rounded-lg border border-border px-3 py-3">
        <p className="sr-only">טוען אזורים</p>
        <div className="h-8 animate-pulse rounded-lg bg-secondary" />
      </div>
    );
  }

  function toggleRegion(regionId: string) {
    const next = toggleRegionSelection(selection, regionId);
    if (!next.regionIds.includes(regionId) && drillRegionId === regionId) setDrillRegionId(null);
    onChange(next);
  }

  function toggleMunicipality(municipalityId: string, regionId: string) {
    onChange(toggleMunicipalitySelection(selection, municipalityId, regionId));
  }

  return (
    <fieldset>
      <legend className="text-label tracking-wide text-muted uppercase">אזורים</legend>
      <p className="mt-1 text-xs leading-5 text-muted">
        אפשר לסמן אזורים על המפה, ואז לרדת לרשויות. הסימון מופיע גם ברשימה, וההרשמה נשמרת
        לפי הערים, האזורים והרשויות שבחרתם.
      </p>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="mt-2">
        <Button
          variant={mapOpen ? "primary" : "secondary"}
          className="w-full px-3"
          aria-pressed={mapOpen}
          onClick={() => setMapOpen((open) => !open)}
        >
          בחירה על המפה
        </Button>
      </div>
      {mapOpen ? (
        <div className="relative mt-3 h-80 overflow-hidden rounded-lg border border-border md:h-96">
          {token ? (
            <RegionPickerMap
              token={token}
              regions={regions}
              municipalities={drilled}
              selectedRegionIds={selection.regionIds}
              selectedMunicipalityIds={selection.municipalityIds}
              drillRegionId={drillRegionId}
              onToggleRegion={toggleRegion}
              onToggleMunicipality={(municipalityId) => {
                if (drillRegionId) toggleMunicipality(municipalityId, drillRegionId);
              }}
            />
          ) : (
            <MapPlaceholder layout="mini" reason="missing-token" />
          )}
        </div>
      ) : null}
      <div className="mt-2 rounded-lg border border-border px-3 py-1.5">
        {regions.features.map((feature) => {
          const id = feature.properties.id;
          const name = feature.properties.name_he;
          if (!name) return null;
          const checked = selection.regionIds.includes(id);
          const open = drillRegionId === id;
          const panelId = `municipalities-${id}`;
          return (
            <div key={id} className="border-b border-border py-1 last:border-b-0">
              <div className="flex items-center gap-2">
                <label className="flex min-w-0 flex-1 items-center gap-3 py-1 text-sm">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRegion(id)}
                    className="h-4 w-4 shrink-0 rounded-md border border-input accent-primary"
                  />
                  <span className="truncate">{name}</span>
                </label>
                {checked ? (
                  <Button
                    variant={open ? "primary" : "secondary"}
                    className="px-3"
                    aria-pressed={open}
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() => setDrillRegionId(open ? null : id)}
                  >
                    רשויות
                  </Button>
                ) : null}
              </div>
              {open ? (
                <fieldset id={panelId} className="mt-1 rounded-lg border border-border px-3 py-2">
                  <legend className="px-1 text-label text-muted">רשויות</legend>
                  <MunicipalityList
                    municipalities={drilled}
                    failed={municipalityLoad.failed}
                    onRetry={municipalityLoad.retry}
                    selectedIds={selection.municipalityIds}
                    onToggle={(municipalityId) => toggleMunicipality(municipalityId, id)}
                  />
                </fieldset>
              ) : null}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

function municipalitiesForRegionOrEmpty(
  collection: ReturnType<typeof useMunicipalities>["municipalities"],
  regionId: string,
) {
  if (!collection) return null;
  return municipalitiesForRegion(collection, regionId);
}

function MunicipalityList({
  municipalities,
  failed,
  onRetry,
  selectedIds,
  onToggle,
}: {
  municipalities: ReturnType<typeof municipalitiesForRegionOrEmpty>;
  failed: boolean;
  onRetry: () => void;
  selectedIds: readonly string[];
  onToggle: (municipalityId: string) => void;
}) {
  if (failed) {
    return (
      <div role="alert" className="py-1">
        <p className="text-sm text-muted">לא הצלחנו לטעון את הרשויות.</p>
        <Button variant="secondary" className="mt-2 px-3" onClick={onRetry}>
          נסו שוב
        </Button>
      </div>
    );
  }
  if (!municipalities) {
    return (
      <div aria-busy="true" className="py-1">
        <p className="sr-only">טוען רשויות</p>
        <div className="h-8 animate-pulse rounded-lg bg-secondary" />
      </div>
    );
  }
  if (municipalities.features.length === 0) return null;
  return (
    <div className="max-h-48 overflow-y-auto overscroll-contain">
      {municipalities.features.map((feature) => {
        const name = feature.properties.name_he;
        if (!name) return null;
        return (
          <label key={feature.properties.id} className="flex items-center gap-3 py-2 text-sm">
            <input
              type="checkbox"
              checked={selectedIds.includes(feature.properties.id)}
              onChange={() => onToggle(feature.properties.id)}
              className="h-4 w-4 shrink-0 rounded-md border border-input accent-primary"
            />
            <span>{name}</span>
          </label>
        );
      })}
    </div>
  );
}
