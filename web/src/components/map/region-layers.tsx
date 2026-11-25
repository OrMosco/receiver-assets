"use client";

import { useMemo } from "react";
import { Layer, Source } from "react-map-gl/mapbox";
import { regionLabelCollection, type MunicipalityCollection, type RegionCollection } from "@/lib/regions/geo";
import {
  MUNICIPALITY_FILL_LAYER_ID,
  MUNICIPALITY_LINE_LAYER_ID,
  MUNICIPALITY_SOURCE_ID,
  REGION_FILL_LAYER_ID,
  REGION_LABEL_LAYER_ID,
  REGION_LABEL_SOURCE_ID,
  REGION_LINE_LAYER_ID,
  REGION_SOURCE_ID,
  municipalityFillPaint,
  municipalityLinePaint,
  regionFillPaint,
  regionLabelLayout,
  regionLabelPaint,
  regionLineLayout,
  regionLinePaint,
  type RegionColors,
} from "@/lib/regions/paint";

export function RegionLayers({
  regions,
  colors,
  hoveredId,
  selectedIds,
  beforeId,
  municipalities,
  municipalityHoveredId,
  municipalitySelectedIds,
}: {
  regions: RegionCollection;
  colors: RegionColors;
  hoveredId: string | null;
  selectedIds: readonly string[];
  beforeId?: string;
  municipalities?: MunicipalityCollection | null;
  municipalityHoveredId?: string | null;
  municipalitySelectedIds?: readonly string[];
}) {
  const labels = useMemo(() => regionLabelCollection(regions), [regions]);
  const municipalitySelection = municipalitySelectedIds ?? [];

  return (
    <>
      <Source id={REGION_SOURCE_ID} type="geojson" data={regions}>
        <Layer
          id={REGION_FILL_LAYER_ID}
          type="fill"
          beforeId={beforeId}
          paint={regionFillPaint(colors, hoveredId, selectedIds)}
        />
        <Layer
          id={REGION_LINE_LAYER_ID}
          type="line"
          beforeId={beforeId}
          layout={regionLineLayout()}
          paint={regionLinePaint(colors, hoveredId, selectedIds)}
        />
      </Source>
      <Source id={REGION_LABEL_SOURCE_ID} type="geojson" data={labels}>
        <Layer
          id={REGION_LABEL_LAYER_ID}
          type="symbol"
          beforeId={beforeId}
          layout={regionLabelLayout()}
          paint={regionLabelPaint(colors)}
        />
      </Source>
      {municipalities && municipalities.features.length > 0 ? (
        <Source id={MUNICIPALITY_SOURCE_ID} type="geojson" data={municipalities}>
          <Layer
            id={MUNICIPALITY_FILL_LAYER_ID}
            type="fill"
            beforeId={beforeId}
            paint={municipalityFillPaint(colors, municipalityHoveredId ?? null, municipalitySelection)}
          />
          <Layer
            id={MUNICIPALITY_LINE_LAYER_ID}
            type="line"
            beforeId={beforeId}
            layout={regionLineLayout()}
            paint={municipalityLinePaint(colors)}
          />
        </Source>
      ) : null}
    </>
  );
}
