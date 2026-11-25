"use client";

import { useEffect, useState } from "react";
import {
  loadMunicipalitiesGeoJson,
  loadRegionsGeoJson,
  type MunicipalityCollection,
  type RegionCollection,
} from "@/lib/regions/geo";

export function useRegions(): { regions: RegionCollection | null; failed: boolean } {
  const [regions, setRegions] = useState<RegionCollection | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadRegionsGeoJson()
      .then((data) => {
        if (active) setRegions(data);
      })
      .catch((error: unknown) => {
        console.error("[receiver-properties] regions", error);
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return { regions, failed };
}

/** Fetches municipality polygons the first time a caller asks for them. */
export function useMunicipalities(enabled: boolean): MunicipalityCollection | null {
  const [collection, setCollection] = useState<MunicipalityCollection | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loadMunicipalitiesGeoJson()
      .then((data) => {
        if (active) setCollection(data);
      })
      .catch((error: unknown) => {
        console.error("[receiver-properties] municipalities", error);
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  return collection;
}
