/** Server-side beta switches. Keep the beta off the production deployment. */
export function propertyAgentEnabled() {
  return process.env.PROPERTY_AGENT_ENABLED === "true" && process.env.VERCEL_ENV !== "production";
}

/** Temporary: skip sign-in for paid routing only on a Vercel Preview. Never on production, and never when VERCEL_ENV is unset. */
export function propertyAgentAnonymousPreviewAllowed() {
  return process.env.PROPERTY_AGENT_ALLOW_ANONYMOUS_PREVIEW === "true" && process.env.VERCEL_ENV === "preview";
}
