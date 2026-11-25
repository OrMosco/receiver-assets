"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Map, { Layer, Source } from "react-map-gl/mapbox";
import {
  type ErrorEvent,
  type ExpressionSpecification,
  type GeoJSONSource,
  type Map as MapboxMap,
  type MapMouseEvent,
} from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { MapStyleToggle, type Basemap } from "@/components/map/map-style-toggle";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import { PropertySheet } from "@/components/map/property-sheet";
import { REGION_CHIP_CLEARANCE_PX, RegionChip } from "@/components/map/region-chip";
import { RegionLayers } from "@/components/map/region-layers";
import { MAP_FIT_MAX_ZOOM, fitPadding, pointBounds } from "@/lib/map/fit";
import { applyHebrewPlaceNames, type StyleLayerLike } from "@/lib/map/hebrew-labels";
import {
  markerHitBounds,
  hoveredFeatureId,
  orderClickFeatures,
  propertyMapInteractiveLayers,
  readClickFeature,
  resolveMapClick,
  PROPERTY_CLICK_LAYER_IDS,
} from "@/lib/map/hit";
import { toPropertyFeatures, type MapListing } from "@/lib/map/listings";
import { mapboxPublicToken } from "@/lib/map/token";
import {
  CLUSTER_COUNT_LAYER_ID,
  CLUSTER_LAYER_ID,
  CLUSTER_MAX_ZOOM,
  CLUSTER_RADIUS_PX,
  ISRAEL_VIEW,
  LIGHT_STYLE,
  POINT_LAYER_ID,
  PROPERTY_SOURCE_ID,
  SATELLITE_STYLE,
  clusterCirclePaint,
  clusterCountLayout,
  clusterCountPaint,
  pointCirclePaint,
  readMapColors,
  type MapColors,
} from "@/lib/map/paint";
import {
  filterListingsByRegion,
  isRegionId,
  regionBounds,
  type RegionCollection,
} from "@/lib/regions/geo";
import { REGION_FILL_LAYER_ID, REGION_LABEL_LAYER_ID, readRegionColors, type RegionColors } from "@/lib/regions/paint";
import { useRegions } from "@/lib/regions/use-region-data";

const skipLabels = [CLUSTER_COUNT_LAYER_ID, REGION_LABEL_LAYER_ID];

function labelMap(map: MapboxMap) {
  return {
    getStyle: () => map.getStyle() as { layers?: StyleLayerLike[] } | undefined,
    setLayoutProperty: (layerId: string, name: "text-field" | "text-font", value: readonly unknown[]) => {
      if (name === "text-field") {
        map.setLayoutProperty(layerId, "text-field", [...value] as ExpressionSpecification);
        return;
      }
      map.setLayoutProperty(layerId, "text-font", value.map(String));
    },
  };
}

function isFatalMapError(message: string): boolean {
  return /access token|webgl/i.test(message);
}

function moveDuration(): number {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 500;
}

function regionIdFromLocation(): string | null {
  const value = new URLSearchParams(window.location.search).get("region");
  return value && isRegionId(value) ? value : null;
}

function writeRegionParam(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("region", id);
  else url.searchParams.delete("region");
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) window.history.replaceState(null, "", next);
}

function framePadding(frame: HTMLElement | null) {
  const rect = frame?.getBoundingClientRect();
  return fitPadding({
    width: rect?.width ?? window.innerWidth,
    height: rect?.height ?? window.innerHeight,
  });
}

/**
 * Opening camera. react-map-gl applies `bounds` with fitBounds({ duration: 0 })
 * when the map is created, so the first frame is already fitted: no country view
 * first and no animation. The frame is the h-page band under the site header.
 */
function initialView(listings: readonly MapListing[]) {
  const bounds = pointBounds(listings);
  if (!bounds) return ISRAEL_VIEW;
  const headerBottom = document.querySelector("body > header")?.getBoundingClientRect().bottom ?? 0;
  const padding = fitPadding({
    width: window.innerWidth,
    height: Math.max(0, window.innerHeight - Math.max(0, headerBottom)),
  });
  return { bounds, fitBoundsOptions: { padding, maxZoom: MAP_FIT_MAX_ZOOM } };
}

function zoomToCluster(map: MapboxMap, clusterId: number, lng: number, lat: number) {
  const source = map.getSource(PROPERTY_SOURCE_ID);
  if (!source || source.type !== "geojson") return;
  const clustered = source as GeoJSONSource;
  clustered.getClusterExpansionZoom(clusterId, (error, zoom) => {
    if (error || zoom == null) return;
    map.easeTo({ center: [lng, lat], zoom, duration: moveDuration() });
  });
}

function propertyHitsNear(map: MapboxMap, point: { x: number; y: number }) {
  try {
    if (!PROPERTY_CLICK_LAYER_IDS.every((layerId) => map.getLayer(layerId))) return [];
    return map
      .queryRenderedFeatures(markerHitBounds(point), { layers: [...PROPERTY_CLICK_LAYER_IDS] })
      .flatMap((feature) => {
        const read = readClickFeature(feature);
        return read ? [read] : [];
      });
  } catch {
    return [];
  }
}

export function PropertyMap({ token, listings }: { token: string; listings: MapListing[] }) {
  const accessToken = mapboxPublicToken() ?? token;
  const frameRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapboxMap | null>(null);
  const labeled = useRef(false);
  const { regions } = useRegions();
  const regionsRef = useRef<RegionCollection | null>(null);
  const [basemap, setBasemap] = useState<Basemap>("map");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(regionIdFromLocation);
  const urlRegionRef = useRef<string | null>(selectedRegionId);
  const [hoveredRegionId, setHoveredRegionId] = useState<string | null>(null);
  const hoveredRef = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [canHover] = useState(() => window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  const [colors] = useState<MapColors>(() => readMapColors(getComputedStyle(document.documentElement)));
  const [regionColors] = useState<RegionColors>(() => readRegionColors(getComputedStyle(document.documentElement)));
  const [startView] = useState(() => initialView(listings));

  const activeRegionId =
    selectedRegionId && (!regions || regions.features.some((feature) => feature.properties.id === selectedRegionId))
      ? selectedRegionId
      : null;
  const visibleListings = useMemo(() => {
    if (!activeRegionId) return listings;
    if (regions) return filterListingsByRegion(listings, activeRegionId, regions);
    const tagged = listings.some((listing) => typeof listing.region_id === "string" && listing.region_id.length > 0);
    if (!tagged) return listings;
    return listings.filter((listing) => listing.region_id === activeRegionId);
  }, [activeRegionId, listings, regions]);
  const selected = visibleListings.find((listing) => listing.id === selectedId) ?? null;
  const features = useMemo(() => toPropertyFeatures(visibleListings), [visibleListings]);
  const selectedRegionName =
    regions?.features.find((feature) => feature.properties.id === activeRegionId)?.properties.name_he ?? "";

  const fitRegionById = useCallback((id: string, animate: boolean) => {
    const feature = regionsRef.current?.features.find((item) => item.properties.id === id);
    const bounds = feature ? regionBounds(feature) : null;
    const map = mapRef.current;
    if (!map || !bounds) return false;
    const padding = framePadding(frameRef.current);
    padding.top += REGION_CHIP_CLEARANCE_PX;
    map.fitBounds(bounds, {
      padding,
      maxZoom: MAP_FIT_MAX_ZOOM,
      duration: animate ? moveDuration() : 0,
    });
    return true;
  }, []);

  useEffect(() => {
    regionsRef.current = regions;
  }, [regions]);

  useEffect(() => {
    const id = urlRegionRef.current;
    if (!id || !regions || selectedRegionId !== id) return;
    if (!regions.features.some((feature) => feature.properties.id === id)) {
      urlRegionRef.current = null;
      writeRegionParam(null);
      return;
    }
    if (fitRegionById(id, false)) urlRegionRef.current = null;
  }, [regions, selectedRegionId, fitRegionById]);

  const close = useCallback(() => {
    setSelectedId(null);
    frameRef.current?.focus();
  }, []);

  const chooseRegion = useCallback(
    (id: string) => {
      urlRegionRef.current = null;
      setSelectedRegionId(id);
      setSelectedId(null);
      writeRegionParam(id);
      fitRegionById(id, true);
    },
    [fitRegionById],
  );

  const clearRegion = useCallback(() => {
    urlRegionRef.current = null;
    setSelectedRegionId(null);
    writeRegionParam(null);
    const map = mapRef.current;
    if (!map) return;
    const bounds = pointBounds(listings);
    if (!bounds) {
      map.easeTo({
        center: [ISRAEL_VIEW.longitude, ISRAEL_VIEW.latitude],
        zoom: ISRAEL_VIEW.zoom,
        duration: moveDuration(),
      });
      return;
    }
    map.fitBounds(bounds, { padding: framePadding(frameRef.current), maxZoom: MAP_FIT_MAX_ZOOM, duration: moveDuration() });
  }, [listings]);

  const setHovered = useCallback((id: string | null) => {
    if (hoveredRef.current === id) return;
    hoveredRef.current = id;
    setHoveredRegionId(id);
  }, []);

  const onLoad = useCallback(
    (event: { target: MapboxMap }) => {
      const map = event.target;
      mapRef.current = map;
      if (!labeled.current) {
        labeled.current = true;
        applyHebrewPlaceNames(labelMap(map), skipLabels);
        map.on("style.load", () => applyHebrewPlaceNames(labelMap(map), skipLabels));
      }
      const pending = urlRegionRef.current;
      if (pending && fitRegionById(pending, false)) urlRegionRef.current = null;
    },
    [fitRegionById],
  );

  const onClick = useCallback(
    (event: MapMouseEvent) => {
      const exact = (event.features ?? []).flatMap((feature) => {
        const read = readClickFeature(feature);
        return read ? [read] : [];
      });
      const exactProperties = exact.filter((feature) => feature.layerId === CLUSTER_LAYER_ID || feature.layerId === POINT_LAYER_ID);
      // Property hits win over a region under the same cursor, including the
      // desktop 12px retry. A region fill would otherwise make event.features
      // non-empty and swallow a near-miss marker click.
      const padded = exactProperties.length > 0 ? [] : propertyHitsNear(event.target, event.point);
      const target = resolveMapClick(orderClickFeatures(exact, padded));
      if (target.kind === "cluster") {
        zoomToCluster(event.target, target.clusterId, target.lng, target.lat);
        return;
      }
      if (target.kind === "property") {
        setSelectedId(target.id);
        return;
      }
      if (target.kind === "region") {
        chooseRegion(target.id);
        setSelectedId(null);
        return;
      }
      setSelectedId(null);
      frameRef.current?.focus();
    },
    [chooseRegion],
  );

  const onMouseMove = useCallback(
    (event: MapMouseEvent) => {
      const features = event.features ?? [];
      event.target.getCanvas().style.cursor = features.length > 0 ? "pointer" : "";
      if (!canHover) return;
      setHovered(hoveredFeatureId(features, REGION_FILL_LAYER_ID));
    },
    [canHover, setHovered],
  );

  const onMouseLeave = useCallback(() => {
    setHovered(null);
    const canvas = mapRef.current?.getCanvas();
    if (canvas) canvas.style.cursor = "";
  }, [setHovered]);

  const onError = useCallback((event: ErrorEvent) => {
    if (isFatalMapError(event.error.message)) setFailed(true);
  }, []);

  if (failed) return <MapPlaceholder layout="page" reason="unavailable" />;

  return (
    <div ref={frameRef} tabIndex={-1} className="relative h-page w-full outline-none">
      <h1 className="sr-only">מפת נכסים</h1>
      <nav aria-label="נכסים על המפה" className="sr-only">
        <ul>
          {visibleListings.map((listing) => (
            <li key={listing.id}>
              <button type="button" onClick={() => setSelectedId(listing.id)}>
                {listing.city}, {listing.address}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {regions ? (
        <nav aria-label="אזורים" className="sr-only">
          <ul>
            {regions.features.map((feature) => (
              <li key={feature.properties.id}>
                <button
                  type="button"
                  aria-pressed={activeRegionId === feature.properties.id}
                  onClick={() => chooseRegion(feature.properties.id)}
                >
                  {feature.properties.name_he}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <Map
        mapboxAccessToken={accessToken}
        initialViewState={startView}
        mapStyle={basemap === "satellite" ? SATELLITE_STYLE : LIGHT_STYLE}
        interactiveLayerIds={propertyMapInteractiveLayers(Boolean(regions))}
        onLoad={onLoad}
        onClick={onClick}
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeave}
        onError={onError}
      >
        {regions ? (
          <RegionLayers
            regions={regions}
            colors={regionColors}
            hoveredId={canHover ? hoveredRegionId : null}
            selectedIds={activeRegionId ? [activeRegionId] : []}
            beforeId={CLUSTER_LAYER_ID}
          />
        ) : null}
        <Source
          id={PROPERTY_SOURCE_ID}
          type="geojson"
          data={features}
          cluster
          clusterRadius={CLUSTER_RADIUS_PX}
          clusterMaxZoom={CLUSTER_MAX_ZOOM}
        >
          <Layer id={CLUSTER_LAYER_ID} type="circle" filter={["has", "point_count"]} paint={clusterCirclePaint(colors)} />
          <Layer
            id={CLUSTER_COUNT_LAYER_ID}
            type="symbol"
            filter={["has", "point_count"]}
            layout={clusterCountLayout()}
            paint={clusterCountPaint(colors)}
          />
          <Layer
            id={POINT_LAYER_ID}
            type="circle"
            filter={["!", ["has", "point_count"]]}
            paint={pointCirclePaint(colors, selectedId)}
          />
        </Source>
      </Map>
      <MapStyleToggle value={basemap} onChange={setBasemap} />
      <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4" aria-live="polite">
        {selectedRegionName ? (
          <div className="pointer-events-auto max-w-full">
            <RegionChip name={selectedRegionName} onClear={clearRegion} />
          </div>
        ) : null}
      </div>
      {listings.length === 0 ? (
        <p className="pointer-events-none absolute inset-x-4 top-16 z-10 mx-auto max-w-lg rounded-2xl border border-border bg-card px-4 py-3 text-center text-body text-muted shadow">
          אין נכסים עם מיקום להצגה
        </p>
      ) : visibleListings.length === 0 && selectedRegionName ? (
        <p className="pointer-events-none absolute inset-x-4 top-32 z-10 mx-auto max-w-lg rounded-2xl border border-border bg-card px-4 py-3 text-center text-body text-muted shadow">
          אין נכסים באזור שנבחר
        </p>
      ) : null}
      {selected ? <PropertySheet property={selected} onClose={close} /> : null}
    </div>
  );
}
