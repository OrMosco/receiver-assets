"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Map from "react-map-gl/mapbox";
import type { ErrorEvent, Map as MapboxMap, MapMouseEvent } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { RegionLayers } from "@/components/map/region-layers";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import {
  hoveredFeatureId,
  readClickFeature,
  regionPickerInteractiveLayers,
  resolveMapClick,
} from "@/lib/map/hit";
import { ISRAEL_VIEW, LIGHT_STYLE } from "@/lib/map/paint";
import { mapboxPublicToken } from "@/lib/map/token";
import {
  collectionBounds,
  regionBounds,
  type MunicipalityCollection,
  type RegionCollection,
} from "@/lib/regions/geo";
import { MUNICIPALITY_FILL_LAYER_ID, REGION_FILL_LAYER_ID, readRegionColors } from "@/lib/regions/paint";

function moveDuration(): number {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 500;
}

function isFatalMapError(message: string): boolean {
  return /access token|webgl/i.test(message);
}

function featureName(
  regions: RegionCollection,
  municipalities: MunicipalityCollection | null,
  hoveredRegionId: string | null,
  hoveredMunicipalityId: string | null,
): string {
  if (hoveredMunicipalityId && municipalities) {
    const name = municipalities.features.find((feature) => feature.properties.id === hoveredMunicipalityId)
      ?.properties.name_he;
    if (name) return name;
  }
  if (hoveredRegionId) {
    return regions.features.find((feature) => feature.properties.id === hoveredRegionId)?.properties.name_he ?? "";
  }
  return "";
}

export function RegionPickerMap({
  token,
  regions,
  municipalities,
  selectedRegionIds,
  selectedMunicipalityIds,
  drillRegionId,
  onToggleRegion,
  onToggleMunicipality,
}: {
  token: string;
  regions: RegionCollection;
  municipalities: MunicipalityCollection | null;
  selectedRegionIds: readonly string[];
  selectedMunicipalityIds: readonly string[];
  drillRegionId: string | null;
  onToggleRegion: (regionId: string) => void;
  onToggleMunicipality: (municipalityId: string) => void;
}) {
  const accessToken = mapboxPublicToken() ?? token;
  const mapRef = useRef<MapboxMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [hoveredRegionId, setHoveredRegionId] = useState<string | null>(null);
  const [hoveredMunicipalityId, setHoveredMunicipalityId] = useState<string | null>(null);
  const hoveredRegionRef = useRef<string | null>(null);
  const hoveredMunicipalityRef = useRef<string | null>(null);
  const [canHover] = useState(() => window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  const [colors] = useState(() => readRegionColors(getComputedStyle(document.documentElement)));
  const [startView] = useState(() => {
    const bounds = collectionBounds(regions.features);
    if (!bounds) return ISRAEL_VIEW;
    return { bounds, fitBoundsOptions: { padding: 24, maxZoom: 8 } };
  });
  const drilling = drillRegionId !== null;
  const drillRef = useRef(drillRegionId);
  const interactiveLayerIds = regionPickerInteractiveLayers(drilling, Boolean(municipalities));
  const hoverName = featureName(regions, municipalities, hoveredRegionId, hoveredMunicipalityId);

  const fittedDrill = useRef<string | null>(null);
  const fitDrill = useCallback(
    (regionId: string | null) => {
      const map = mapRef.current;
      if (!map || fittedDrill.current === regionId) return;
      fittedDrill.current = regionId;
      if (!regionId) {
        const bounds = collectionBounds(regions.features);
        if (bounds) map.fitBounds(bounds, { padding: 24, maxZoom: 8, duration: moveDuration() });
        return;
      }
      const feature = regions.features.find((item) => item.properties.id === regionId);
      if (!feature) return;
      map.fitBounds(regionBounds(feature), { padding: 24, maxZoom: 12, duration: moveDuration() });
    },
    [regions],
  );

  useEffect(() => {
    drillRef.current = drillRegionId;
    if (!mapRef.current) return;
    fitDrill(drillRegionId);
  }, [drillRegionId, fitDrill]);

  const onLoad = useCallback(
    (event: { target: MapboxMap }) => {
      mapRef.current = event.target;
      event.target.setCooperativeGestures(true);
      if (drillRef.current) fitDrill(drillRef.current);
    },
    [fitDrill],
  );

  const setHoveredRegion = useCallback((id: string | null) => {
    if (hoveredRegionRef.current === id) return;
    hoveredRegionRef.current = id;
    setHoveredRegionId(id);
  }, []);

  const setHoveredMunicipality = useCallback((id: string | null) => {
    if (hoveredMunicipalityRef.current === id) return;
    hoveredMunicipalityRef.current = id;
    setHoveredMunicipalityId(id);
  }, []);

  const onClick = useCallback(
    (event: MapMouseEvent) => {
      const exact = (event.features ?? []).flatMap((item) => {
        const read = readClickFeature(item);
        return read ? [read] : [];
      });
      const target = resolveMapClick(exact);
      if (target.kind === "municipality") onToggleMunicipality(target.id);
      else if (target.kind === "region") onToggleRegion(target.id);
    },
    [onToggleMunicipality, onToggleRegion],
  );

  const onMouseMove = useCallback(
    (event: MapMouseEvent) => {
      const features = event.features ?? [];
      event.target.getCanvas().style.cursor = features.length > 0 ? "pointer" : "";
      if (!canHover) return;
      setHoveredMunicipality(hoveredFeatureId(features, MUNICIPALITY_FILL_LAYER_ID));
      setHoveredRegion(drilling ? null : hoveredFeatureId(features, REGION_FILL_LAYER_ID));
    },
    [canHover, drilling, setHoveredMunicipality, setHoveredRegion],
  );

  const onMouseLeave = useCallback(() => {
    setHoveredRegion(null);
    setHoveredMunicipality(null);
    const canvas = mapRef.current?.getCanvas();
    if (canvas) canvas.style.cursor = "";
  }, [setHoveredMunicipality, setHoveredRegion]);

  const drilledSelection = useMemo(
    () => (drillRegionId ? selectedMunicipalityIds : []),
    [drillRegionId, selectedMunicipalityIds],
  );

  if (failed) return <MapPlaceholder layout="mini" reason="unavailable" />;

  return (
    <div className="relative h-full w-full">
      <Map
        mapboxAccessToken={accessToken}
        initialViewState={startView}
        mapStyle={LIGHT_STYLE}
        interactiveLayerIds={interactiveLayerIds}
        onLoad={onLoad}
        onClick={onClick}
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeave}
        onError={(event: ErrorEvent) => {
          if (isFatalMapError(event.error.message)) setFailed(true);
        }}
      >
        <RegionLayers
          regions={regions}
          colors={colors}
          hoveredId={hoveredRegionId}
          selectedIds={selectedRegionIds}
          municipalities={drilling ? municipalities : null}
          municipalityHoveredId={hoveredMunicipalityId}
          municipalitySelectedIds={drilledSelection}
        />
      </Map>
      {canHover && hoverName ? (
        <p className="pointer-events-none absolute top-3 start-3 z-10 max-w-full truncate rounded-lg border border-border bg-card px-3 py-1 text-chip text-title shadow">
          {hoverName}
        </p>
      ) : null}
    </div>
  );
}
