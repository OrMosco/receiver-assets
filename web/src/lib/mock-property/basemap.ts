/**
 * Basemap for the mock property page only. The production map is unchanged.
 * Swap the provider here before this page ships; the component reads this object.
 */

import { LIGHT_STYLE, SATELLITE_STYLE } from "@/lib/map/paint";

export const MOCK_PROPERTY_BASEMAP = {
  /** Mapbox satellite with streets. Default on this page. */
  satelliteStyle: SATELLITE_STYLE,
  /** The light style already used on the property page. */
  mapStyle: LIGHT_STYLE,
  initial: "satellite",
} as const;
