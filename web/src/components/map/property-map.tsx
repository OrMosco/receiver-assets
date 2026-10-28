"use client";

import { useCallback, useRef, useState } from "react";
import Map, { Layer, Source } from "react-map-gl/mapbox";
import type { ErrorEvent, ExpressionSpecification, GeoJSONSource, Map as MapboxMap, MapMouseEvent } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { MapStyleToggle, type Basemap } from "@/components/map/map-style-toggle";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import { PropertySheet } from "@/components/map/property-sheet";
import { applyHebrewPlaceNames, type StyleLayerLike } from "@/lib/map/hebrew-labels";
import { saleKindLabel, toPropertyFeatures, type MapListing } from "@/lib/map/listings";
import { mapboxPublicToken } from "@/lib/map/token";
import {
  CLUSTER_COUNT_LAYER_ID,
  CLUSTER_LAYER_ID,
  CLUSTER_MAX_ZOOM,
  CLUSTER_RADIUS_PX,
  LIGHT_STYLE,
  POINT_LAYER_ID,
  PROPERTY_SOURCE_ID,
  SATELLITE_STYLE,
  TEL_AVIV_VIEW,
  clusterCirclePaint,
  clusterCountLayout,
  clusterCountPaint,
  pointCirclePaint,
  readMapColors,
  type MapColors,
} from "@/lib/map/paint";

const skipLabels = [CLUSTER_COUNT_LAYER_ID];

function readClickedFeature(feature: unknown): {
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: unknown[] };
} | null {
  if (!feature || typeof feature !== "object") return null;
  const properties = "properties" in feature ? feature.properties : null;
  const geometry = "geometry" in feature ? feature.geometry : null;
  if (!properties || typeof properties !== "object" || !geometry || typeof geometry !== "object") return null;
  if (!("type" in geometry) || !("coordinates" in geometry) || !Array.isArray(geometry.coordinates)) return null;
  return {
    properties: properties as Record<string, unknown>,
    geometry: { type: String(geometry.type), coordinates: geometry.coordinates },
  };
}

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

function zoomToCluster(map: MapboxMap, clusterId: number, lng: number, lat: number) {
  const source = map.getSource(PROPERTY_SOURCE_ID);
  if (!source || source.type !== "geojson") return;
  const clustered = source as GeoJSONSource;
  clustered.getClusterExpansionZoom(clusterId, (error, zoom) => {
    if (error || zoom == null) return;
    map.easeTo({ center: [lng, lat], zoom, duration: moveDuration() });
  });
}

export function PropertyMap({ token, listings }: { token: string; listings: MapListing[] }) {
  const accessToken = mapboxPublicToken() ?? token;
  const frameRef = useRef<HTMLDivElement>(null);
  const labeled = useRef(false);
  const [basemap, setBasemap] = useState<Basemap>("map");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [colors] = useState<MapColors>(() => readMapColors(getComputedStyle(document.documentElement)));
  const selected = listings.find((listing) => listing.id === selectedId) ?? null;
  const features = toPropertyFeatures(listings);

  const close = useCallback(() => {
    setSelectedId(null);
    frameRef.current?.focus();
  }, []);

  const onLoad = useCallback((event: { target: MapboxMap }) => {
    if (labeled.current) return;
    labeled.current = true;
    const map = event.target;
    applyHebrewPlaceNames(labelMap(map), skipLabels);
    map.on("style.load", () => applyHebrewPlaceNames(labelMap(map), skipLabels));
  }, []);

  const onClick = useCallback((event: MapMouseEvent) => {
    const feature = readClickedFeature(event.features?.[0]);
    if (!feature) {
      setSelectedId(null);
      frameRef.current?.focus();
      return;
    }
    const clusterFlag = feature.properties.cluster;
    if (clusterFlag === true || clusterFlag === "true") {
      const clusterId = Number(feature.properties.cluster_id);
      if (!Number.isInteger(clusterId) || feature.geometry.type !== "Point") return;
      const [lng, lat] = feature.geometry.coordinates;
      if (typeof lng !== "number" || typeof lat !== "number") return;
      zoomToCluster(event.target, clusterId, lng, lat);
      return;
    }
    const id = feature.properties.id;
    if (typeof id === "string") setSelectedId(id);
  }, []);

  const onMouseMove = useCallback((event: MapMouseEvent) => {
    event.target.getCanvas().style.cursor = event.features && event.features.length > 0 ? "pointer" : "";
  }, []);

  const onError = useCallback((event: ErrorEvent) => {
    if (isFatalMapError(event.error.message)) setFailed(true);
  }, []);

  if (failed) return <MapPlaceholder layout="page" reason="unavailable" />;

  return (
    <div ref={frameRef} tabIndex={-1} className="relative h-page w-full outline-none">
      <h1 className="sr-only">מפת נכסים בתל אביב</h1>
      <nav aria-label="נכסים על המפה" className="sr-only">
        <ul>
          {listings.map((listing) => (
            <li key={listing.id}>
              <button type="button" onClick={() => setSelectedId(listing.id)}>
                {saleKindLabel(listing.sale_kind)}, {listing.city}, {listing.address}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <Map
        mapboxAccessToken={accessToken}
        initialViewState={TEL_AVIV_VIEW}
        mapStyle={basemap === "satellite" ? SATELLITE_STYLE : LIGHT_STYLE}
        interactiveLayerIds={[CLUSTER_LAYER_ID, POINT_LAYER_ID]}
        onLoad={onLoad}
        onClick={onClick}
        onMouseMove={onMouseMove}
        onError={onError}
      >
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
      {selected ? <PropertySheet property={selected} onClose={close} /> : null}
    </div>
  );
}
