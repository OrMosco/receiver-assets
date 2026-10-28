/**
 * Public Mapbox token. The property access must stay static:
 * `process.env.NEXT_PUBLIC_MAPBOX_TOKEN`. Next inlines that exact expression
 * at build time. A computed key is left undefined in the client bundle, and
 * the map then renders the placeholder even when Vercel has the variable.
 * A missing or blank value is a placeholder, not an error.
 */
export function mapboxTokenFrom(value: string | undefined | null): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim();
  return token.length > 0 ? token : null;
}

export function mapboxPublicToken(): string | null {
  return mapboxTokenFrom(process.env.NEXT_PUBLIC_MAPBOX_TOKEN);
}
