/** Server-side beta switches. Keep the beta off the production deployment. */
export function propertyAgentEnabled() {
  return process.env.PROPERTY_AGENT_ENABLED === "true" && process.env.VERCEL_ENV !== "production";
}
