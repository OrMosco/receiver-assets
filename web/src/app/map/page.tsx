import { Suspense } from "react";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import { PropertyMapView } from "@/components/map/map-clients";
import { getRepository, readRequestData } from "@/lib/data";
import { locatedProperties } from "@/lib/map/listings";
import { mapboxPublicToken } from "@/lib/map/token";

export const metadata = { title: "מפת נכסים" };

export default function MapPage() {
  return (
    <Suspense fallback={<MapPlaceholder layout="page" reason="loading" />}>
      <MapContent />
    </Suspense>
  );
}

async function MapContent() {
  const listings = await readRequestData(async () => {
    const properties = await getRepository().listActiveProperties({
      areaId: null,
      cities: [],
      propertyTypes: [],
    });
    return locatedProperties(properties);
  });
  const token = mapboxPublicToken();
  if (!token) {
    return (
      <>
        <h1 className="sr-only">מפת נכסים</h1>
        <MapPlaceholder layout="page" reason="missing-token" />
      </>
    );
  }
  return <PropertyMapView token={token} listings={listings} />;
}
