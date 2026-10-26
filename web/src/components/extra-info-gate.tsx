import type { ReactNode } from "react";

/**
 * Groups every extra-info block under the property cards.
 * It renders its children only. A reveal button belongs in this component later.
 */
export function ExtraInfoGate({ children }: { children: ReactNode }) {
  return <div className="space-y-4">{children}</div>;
}
