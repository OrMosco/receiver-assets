"use client";

import { useCallback, useRef, useState } from "react";
import Map, { Layer, Marker, Source } from "react-map-gl/mapbox";
import type { ErrorEvent, ExpressionSpecification, Map as MapboxMap } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import { applyHebrewPlaceNames, type StyleLayerLike } from "@/lib/map/hebrew-labels";
import { toPropertyFeatures, type MapListing } from "@/lib/map/listings";
import { mapboxPublicToken } from "@/lib/map/token";
import { LIGHT_STYLE, POINT_LAYER_ID, pointCirclePaint, readMapColors, type MapColors } from "@/lib/map/paint";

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

export function DetailMiniMap({ token, listing }: { token: string; listing: MapListing }) {
  const accessToken = mapboxPublicToken() ?? token;
  const labeled = useRef(false);
  const [failed, setFailed] = useState(false);
  const [colors] = useState<MapColors>(() => readMapColors(getComputedStyle(document.documentElement)));
  const features = toPropertyFeatures([listing]);

  const onLoad = useCallback((event: { target: MapboxMap }) => {
    if (labeled.current) return;
    labeled.current = true;
    applyHebrewPlaceNames(labelMap(event.target));
  }, []);

  const onError = useCallback((event: ErrorEvent) => {
    if (isFatalMapError(event.error.message)) setFailed(true);
  }, []);

  if (failed) return <MapPlaceholder layout="mini" reason="unavailable" />;

  return (
    <div role="img" aria-label={`זה כאן: ${listing.address}`} className="h-48 w-full sm:h-64">
      <Map
        mapboxAccessToken={accessToken}
        initialViewState={{ longitude: listing.lng, latitude: listing.lat, zoom: 15 }}
        mapStyle={LIGHT_STYLE}
        interactive={false}
        dragPan={false}
        scrollZoom={false}
        doubleClickZoom={false}
        touchZoomRotate={false}
        keyboard={false}
        onLoad={onLoad}
        onError={onError}
      >
        <Source id="property-here" type="geojson" data={features}>
          <Layer id={POINT_LAYER_ID} type="circle" paint={pointCirclePaint(colors, listing.id)} />
        </Source>
        <Marker longitude={listing.lng} latitude={listing.lat} anchor="bottom" offset={[0, -16]}>
          <span className="inline-flex items-center rounded-lg border border-border bg-card px-2 py-1 text-badge text-title shadow">
            זה כאן
          </span>
        </Marker>
      </Map>
    </div>
  );
}
