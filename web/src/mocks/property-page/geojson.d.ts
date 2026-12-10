/** Allows `import x from "./parcels.geojson"`. Cast the result to `ParcelFeatureCollection`. */
declare module "*.geojson" {
  const value: unknown;
  export default value;
}
