import { Suspense } from "react";
import { MapPlaceholder } from "@/components/map/map-placeholder";
import { MockPropertyMap } from "@/components/map/map-clients";
import { readRequestData } from "@/lib/data";
import { mockMapListings } from "@/lib/map/listings";
import { mapboxPublicToken } from "@/lib/map/token";

export const metadata = { title: "מפת נכסים" };

export default function MockMapPage() {
  return (
    <Suspense fallback={<MapPlaceholder layout="page" reason="loading" />}>
      <MockMapContent />
    </Suspense>
  );
}

async function MockMapContent() {
  const listings = await readRequestData(async () => mockMapListings(new Date()));
  const token = mapboxPublicToken();
  if (!token) {
    return (
      <>
        <h1 className="sr-only">מפת נכסים בתל אביב</h1>
        <MapPlaceholder layout="page" reason="missing-token" />
      </>
    );
  }
  return <MockPropertyMap token={token} listings={listings} />;
}
