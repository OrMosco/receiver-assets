"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Map, { Layer, Marker, Source } from "react-map-gl/mapbox";
import type { ErrorEvent, ExpressionSpecification, Map as MapboxMap } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { MapLayerPicker } from "@/components/map/map-layer-picker";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import { MapStyleToggle, type Basemap } from "@/components/map/map-style-toggle";
import { mapStyleForLayer, mockMapLayerById, type MockMapLayer } from "@/lib/mock-property/basemap";
import { applyHebrewPlaceNames, type StyleLayerLike } from "@/lib/map/hebrew-labels";
import { mapboxPublicToken } from "@/lib/map/token";
import { multiPolygonBounds, type MapParcelGeometry } from "@/lib/map/parcel";
import {
  LIGHT_STYLE,
  POINT_LAYER_ID,
  SATELLITE_STYLE,
  parcelFillPaint,
  parcelLinePaint,
  pointCirclePaint,
  readMapColors,
  type MapColors,
} from "@/lib/map/paint";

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

export type DetailMapListing = {
  id: string;
  lat: number;
  lng: number;
  address: string;
};

/**
 * The property-page map. Without `parcel` it is the point used on /properties/[id].
 * A parcel polygon is opt-in, so the production page and /map stay points.
 */
export function DetailMiniMap({
  token,
  listing,
  parcel = null,
  markerLabel = "זה כאן",
  initialBasemap = "map",
  satelliteStyle = SATELLITE_STYLE,
  mapStyle = LIGHT_STYLE,
  layers = null,
  parcelOutline = "brand",
  frameClassName = "",
}: {
  token: string;
  listing: DetailMapListing;
  parcel?: MapParcelGeometry | null;
  markerLabel?: string;
  /** Production stays on the light map. The mock passes its layer list instead. */
  initialBasemap?: Basemap;
  satelliteStyle?: string;
  mapStyle?: string;
  /** When set, the toggle is this list. The first entry is the default. */
  layers?: readonly MockMapLayer[] | null;
  /** Amber outline is the mock parcel. Production does not draw a parcel. */
  parcelOutline?: "brand" | "amber";
  frameClassName?: string;
}) {
  const accessToken = mapboxPublicToken() ?? token;
  const labeled = useRef(false);
  const [failed, setFailed] = useState(false);
  const [basemap, setBasemap] = useState<Basemap>(initialBasemap);
  const [layerId, setLayerId] = useState(() => layers?.[0]?.id ?? "");
  const [colors] = useState<MapColors>(() => readMapColors(getComputedStyle(document.documentElement)));
  const [warning] = useState(() => getComputedStyle(document.documentElement).getPropertyValue("--color-warning").trim());
  const point = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: [
        {
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [listing.lng, listing.lat] as [number, number] },
          properties: { id: listing.id },
        },
      ],
    }),
    [listing.id, listing.lat, listing.lng],
  );
  const parcelData = useMemo(
    () =>
      parcel
        ? {
            type: "FeatureCollection" as const,
            features: [{ type: "Feature" as const, geometry: parcel, properties: {} }],
          }
        : null,
    [parcel],
  );

  const fitParcel = useCallback(
    (map: MapboxMap) => {
      if (!parcel) return;
      const bounds = multiPolygonBounds(parcel);
      if (!bounds) return;
      map.fitBounds(bounds, { padding: { top: 56, bottom: 36, left: 36, right: 36 }, maxZoom: 18, duration: 0 });
    },
    [parcel],
  );

  const onLoad = useCallback(
    (event: { target: MapboxMap }) => {
      const map = event.target;
      fitParcel(map);
      if (labeled.current) return;
      labeled.current = true;
      applyHebrewPlaceNames(labelMap(map));
      map.on("style.load", () => {
        applyHebrewPlaceNames(labelMap(map));
        fitParcel(map);
      });
    },
    [fitParcel],
  );

  const onError = useCallback((event: ErrorEvent) => {
    if (isFatalMapError(event.error.message)) setFailed(true);
  }, []);

  if (failed) return <MapPlaceholder layout="mini" reason="unavailable" />;

  const activeLayer = layers && layers.length > 0 ? mockMapLayerById(layers, layerId) : null;
  const overlayKey = activeLayer?.id ?? basemap;
  const amber = parcelOutline === "amber" && warning.length > 0;
  const fillPaint = amber
    ? { "fill-color": warning, "fill-opacity": 0.08 }
    : parcelFillPaint(colors);
  const linePaint = amber
    ? { "line-color": warning, "line-width": 7 }
    : parcelLinePaint(colors);

  return (
    <div className={`relative h-48 w-full overflow-hidden sm:h-64 ${frameClassName}`.trim()}>
      <div role="img" aria-label={`${markerLabel}: ${listing.address}`} className="h-full w-full">
        <Map
          mapboxAccessToken={accessToken}
          initialViewState={{ longitude: listing.lng, latitude: listing.lat, zoom: 15 }}
          mapStyle={
            activeLayer ? mapStyleForLayer(activeLayer) : basemap === "satellite" ? satelliteStyle : mapStyle
          }
          interactive={false}
          dragPan={false}
          scrollZoom={false}
          doubleClickZoom={false}
          touchZoomRotate={false}
          keyboard={false}
          onLoad={onLoad}
          onError={onError}
        >
          {parcelData ? (
            <Source key={overlayKey} id="property-parcel" type="geojson" data={parcelData}>
              <Layer id="property-parcel-fill" type="fill" paint={fillPaint} />
              <Layer id="property-parcel-line" type="line" paint={linePaint} />
            </Source>
          ) : (
            <Source key={overlayKey} id="property-here" type="geojson" data={point}>
              <Layer id={POINT_LAYER_ID} type="circle" paint={pointCirclePaint(colors, listing.id)} />
            </Source>
          )}
          <Marker longitude={listing.lng} latitude={listing.lat} anchor="bottom" offset={[0, -16]}>
            <span className="inline-flex items-center whitespace-nowrap rounded-lg border border-border bg-card px-2 py-1 text-badge text-title shadow">
              {markerLabel}
            </span>
          </Marker>
        </Map>
      </div>
      {layers && layers.length > 1 ? (
        <MapLayerPicker layers={layers} value={activeLayer?.id ?? ""} onChange={setLayerId} />
      ) : (
        <MapStyleToggle value={basemap} onChange={setBasemap} />
      )}
    </div>
  );
}
