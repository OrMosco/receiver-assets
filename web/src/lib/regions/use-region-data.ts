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
export function useMunicipalities(enabled: boolean): {
  municipalities: MunicipalityCollection | null;
  failed: boolean;
  retry: () => void;
} {
  const [collection, setCollection] = useState<MunicipalityCollection | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loadMunicipalitiesGeoJson()
      .then((data) => {
        if (!active) return;
        setCollection(data);
        setFailed(false);
      })
      .catch((error: unknown) => {
        console.error("[receiver-properties] municipalities", error);
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [enabled, attempt]);

  return {
    municipalities: collection,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((current) => current + 1);
    },
  };
}
