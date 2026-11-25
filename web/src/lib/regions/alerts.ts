/**
 * Region and municipality choices for subscribe_to_alerts (migration 027).
 * A region with no municipalities is the whole region. A municipality narrows
 * its own region, and the RPC can derive that region when it is not sent.
 * `municipalityRegions` remembers which region each municipality belongs to,
 * so clearing a region drops its municipalities even when the geojson is not loaded.
 */

export type RegionAlertSelection = {
  regionIds: readonly string[];
  municipalityIds: readonly string[];
  municipalityRegions: Readonly<Record<string, string>>;
};

export type StagedRegionAlertSelection = {
  regionIds: string[];
  municipalityIds: string[];
  municipalityRegions: Record<string, string>;
};

export const emptyRegionAlertSelection: RegionAlertSelection = {
  regionIds: [],
  municipalityIds: [],
  municipalityRegions: {},
};

/** Deduped ids for `p_region_ids` and `p_municipality_ids`. */
export function stageRegionAlertSelection(selection: RegionAlertSelection): StagedRegionAlertSelection {
  const municipalityIds = uniqueIds(selection.municipalityIds);
  const kept = new Set(municipalityIds);
  return {
    regionIds: uniqueIds(selection.regionIds),
    municipalityIds,
    municipalityRegions: Object.fromEntries(
      Object.entries(selection.municipalityRegions).filter(([id]) => kept.has(id)),
    ),
  };
}

export function toggleRegionSelection(selection: RegionAlertSelection, regionId: string): RegionAlertSelection {
  if (!selection.regionIds.includes(regionId)) {
    return {
      regionIds: [...selection.regionIds, regionId],
      municipalityIds: selection.municipalityIds,
      municipalityRegions: selection.municipalityRegions,
    };
  }
  const municipalityRegions = { ...selection.municipalityRegions };
  const municipalityIds = selection.municipalityIds.filter((id) => {
    if (municipalityRegions[id] !== regionId) return true;
    delete municipalityRegions[id];
    return false;
  });
  return {
    regionIds: selection.regionIds.filter((id) => id !== regionId),
    municipalityIds,
    municipalityRegions,
  };
}

export function toggleMunicipalitySelection(
  selection: RegionAlertSelection,
  municipalityId: string,
  regionId: string,
): RegionAlertSelection {
  const selected = selection.municipalityIds.includes(municipalityId);
  const municipalityRegions = { ...selection.municipalityRegions };
  if (selected) {
    delete municipalityRegions[municipalityId];
    return {
      regionIds: selection.regionIds,
      municipalityIds: selection.municipalityIds.filter((id) => id !== municipalityId),
      municipalityRegions,
    };
  }
  municipalityRegions[municipalityId] = regionId;
  return {
    regionIds: selection.regionIds,
    municipalityIds: [...selection.municipalityIds, municipalityId],
    municipalityRegions,
  };
}

function uniqueIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}
