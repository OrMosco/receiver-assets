"use client";

import dynamic from "next/dynamic";
import { Component, type ReactNode } from "react";
import { MapPlaceholder, type MapPlaceholderReason } from "@/components/map/map-placeholder";
import type { MapListing } from "@/lib/map/listings";
import type { MapParcelGeometry } from "@/lib/map/parcel";
import type { DetailMapListing } from "@/components/map/detail-mini-map";
import type { MockMapLayer } from "@/lib/mock-property/basemap";

const PropertyMap = dynamic(
  () => import("@/components/map/property-map").then((mod) => mod.PropertyMap),
  { ssr: false, loading: () => <MapPlaceholder layout="page" reason="loading" /> },
);

const DetailMiniMap = dynamic(
  () => import("@/components/map/detail-mini-map").then((mod) => mod.DetailMiniMap),
  { ssr: false, loading: () => <MapPlaceholder layout="mini" reason="loading" /> },
);

class MapBoundary extends Component<
  { children: ReactNode; layout: "page" | "mini" },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      const reason: MapPlaceholderReason = "unavailable";
      return <MapPlaceholder layout={this.props.layout} reason={reason} />;
    }
    return this.props.children;
  }
}

export function PropertyMapView({ token, listings }: { token: string; listings: MapListing[] }) {
  return (
    <MapBoundary layout="page">
      <PropertyMap token={token} listings={listings} />
    </MapBoundary>
  );
}

export function PropertyDetailMap({
  token,
  listing,
  parcel = null,
  markerLabel = "זה כאן",
  initialBasemap = "map",
  satelliteStyle,
  mapStyle,
  layers = null,
  parcelOutline = "brand",
  frameClassName = "",
}: {
  token: string;
  listing: DetailMapListing;
  parcel?: MapParcelGeometry | null;
  markerLabel?: string;
  initialBasemap?: "map" | "satellite";
  satelliteStyle?: string;
  mapStyle?: string;
  layers?: readonly MockMapLayer[] | null;
  parcelOutline?: "brand" | "amber";
  frameClassName?: string;
}) {
  return (
    <MapBoundary layout="mini">
      <DetailMiniMap
        token={token}
        listing={listing}
        parcel={parcel}
        markerLabel={markerLabel}
        initialBasemap={initialBasemap}
        satelliteStyle={satelliteStyle}
        mapStyle={mapStyle}
        layers={layers}
        parcelOutline={parcelOutline}
        frameClassName={frameClassName}
      />
    </MapBoundary>
  );
}
