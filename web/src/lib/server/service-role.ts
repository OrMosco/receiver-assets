import "server-only";

import { createServiceRoleClient } from "@/lib/server/service-role-client";
import { readServiceRoleConfig } from "@/lib/server/service-role-config";

/** Service-role client for Route Handlers. The key is read at call time, not at import. */
export function getServiceRoleClient() {
  const { url, serviceRoleKey } = readServiceRoleConfig(process.env);
  return createServiceRoleClient(url, serviceRoleKey);
}
