/**
 * Public Mapbox token. The name is assembled so Next does not inline an empty
 * build-time value. The server reads it per request and passes it into the map.
 * A missing token is a placeholder, not an error.
 */
const TOKEN_NAME = ["NEXT", "PUBLIC", "MAPBOX", "TOKEN"].join("_");

export function mapboxTokenFrom(value: string | undefined | null): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim();
  return token.length > 0 ? token : null;
}

export function mapboxPublicToken(): string | null {
  return mapboxTokenFrom(process.env[TOKEN_NAME]);
}
