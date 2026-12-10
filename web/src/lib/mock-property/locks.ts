/**
 * Page-level purchase for the property mock. There is no per-tab price.
 * The open page is the default (a buyer). `?access=locked` previews the
 * pre-purchase card. Flip `MOCK_PAGE_LOCKED_BY_DEFAULT` to open on that card.
 */

export const MOCK_PAGE_LOCKED_BY_DEFAULT = false;

export const MOCK_PURCHASE_ACTIONS = [
  { id: "page", label: "פתח דף נכס" },
  { id: "subscription", label: "מנוי" },
] as const;

export type MockPurchaseAction = (typeof MOCK_PURCHASE_ACTIONS)[number]["id"];

export const MOCK_ACCESS_MODES = ["opened", "locked"] as const;
export type MockAccessMode = (typeof MOCK_ACCESS_MODES)[number];

export function parseAccessMode(value: string | null | undefined): MockAccessMode {
  if (value === "locked") return "locked";
  if ((value == null || value === "") && MOCK_PAGE_LOCKED_BY_DEFAULT) return "locked";
  return "opened";
}

/** True only for the optional pre-purchase preview. The open page hides nothing we know. */
export function isPrePurchase(access: MockAccessMode): boolean {
  return access === "locked";
}
