export type MenuCurrent = {
  favorites: boolean;
  alerts: boolean;
  assets: boolean;
  chat: boolean;
};

/**
 * Which menu rows match the URL.
 * `/?saved=1` is the favorites row, so the assets row stays inactive there.
 */
export function menuCurrent(pathname: string | null, search: string): MenuCurrent {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const saved = new URLSearchParams(raw).get("saved") === "1";
  const onAssets =
    pathname === "/" ||
    pathname === "/map" ||
    (pathname?.startsWith("/properties") ?? false);
  return {
    favorites: pathname === "/" && saved,
    alerts: pathname?.startsWith("/alerts") ?? false,
    assets: onAssets && !(pathname === "/" && saved),
    chat: pathname === "/chat",
  };
}
