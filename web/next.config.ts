import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    qualities: [75, 85],
    // Approved property photos (migration 017): the public bucket only, no query strings.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        port: "",
        pathname: "/storage/v1/object/public/property-images/**",
        search: "",
      },
    ],
  },
  async redirects() {
    return [
      { source: "/mock/map", destination: "/map", permanent: false },
      { source: "/mock/map/:id", destination: "/map", permanent: false },
    ];
  },
  turbopack: {
    root: path.resolve(import.meta.dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
      // The property-page mock imports parcels.geojson. Turbopack only parses JSON by extension.
      "*.geojson": {
        type: "json",
      },
    },
  },
};

export default nextConfig;
