/**
 * Region choices on the alerts form.
 * subscribe_to_alerts accepts only area ids, so this selection is not stored.
 */

export type RegionAlertSelection = {
  regionIds: readonly string[];
  municipalityIds: readonly string[];
};

export const emptyRegionAlertSelection: RegionAlertSelection = {
  regionIds: [],
  municipalityIds: [],
};

/**
 * TODO(regions-rpc): subscribe_to_alerts accepts only area_ids.
 * Pass the returned regionIds and municipalityIds into that RPC when it grows
 * those arguments. A selected region with no municipality ids means the whole
 * region. Municipality ids narrow a region the person also selected.
 * Until then the signup keeps storing cities only, and this value stays on the client.
 */
export function stageRegionAlertSelection(selection: RegionAlertSelection): RegionAlertSelection {
  return {
    regionIds: uniqueIds(selection.regionIds),
    municipalityIds: uniqueIds(selection.municipalityIds),
  };
}

export function toggleRegionSelection(
  selection: RegionAlertSelection,
  regionId: string,
  municipalityIdsInRegion: readonly string[],
): RegionAlertSelection {
  if (selection.regionIds.includes(regionId)) {
    const drop = new Set(municipalityIdsInRegion);
    return {
      regionIds: selection.regionIds.filter((id) => id !== regionId),
      municipalityIds: selection.municipalityIds.filter((id) => !drop.has(id)),
    };
  }
  return {
    regionIds: [...selection.regionIds, regionId],
    municipalityIds: [...selection.municipalityIds],
  };
}

export function toggleMunicipalitySelection(
  selection: RegionAlertSelection,
  municipalityId: string,
): RegionAlertSelection {
  const selected = selection.municipalityIds.includes(municipalityId);
  return {
    regionIds: selection.regionIds,
    municipalityIds: selected
      ? selection.municipalityIds.filter((id) => id !== municipalityId)
      : [...selection.municipalityIds, municipalityId],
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
