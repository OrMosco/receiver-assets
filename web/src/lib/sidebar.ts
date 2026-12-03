/** Desktop sidebar: open state, its storage, and which row matches the URL. */

export const SIDEBAR_STORAGE_KEY = "receiver-sidebar";

export type SidebarState = "expanded" | "collapsed";

/** First visit, the server render, and anything unreadable all get the narrow rail. */
export const DEFAULT_SIDEBAR_STATE: SidebarState = "collapsed";

export function sidebarStorageValue(raw: string | null | undefined): SidebarState {
  return raw === "expanded" ? "expanded" : DEFAULT_SIDEBAR_STATE;
}

export function nextSidebarState(state: SidebarState): SidebarState {
  return state === "expanded" ? "collapsed" : "expanded";
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export type SidebarStore = {
  get: () => SidebarState;
  set: (state: SidebarState) => void;
  toggle: () => void;
  subscribe: (listener: () => void) => () => void;
};

/**
 * A tiny external store for `useSyncExternalStore`.
 * Storage can throw (private mode, blocked cookies). The last choice then lives in memory for the tab.
 */
export function createSidebarStore(storage: () => StorageLike | null): SidebarStore {
  const listeners = new Set<() => void>();
  let memory: SidebarState | null = null;

  function get(): SidebarState {
    if (memory !== null) return memory;
    try {
      return sidebarStorageValue(storage()?.getItem(SIDEBAR_STORAGE_KEY));
    } catch {
      return DEFAULT_SIDEBAR_STATE;
    }
  }

  function set(state: SidebarState) {
    memory = state;
    try {
      storage()?.setItem(SIDEBAR_STORAGE_KEY, state);
    } catch {
      // Storage is optional. The rail still opens and closes for this tab.
    }
    for (const listener of listeners) listener();
  }

  return {
    get,
    set,
    toggle: () => set(nextSidebarState(get())),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type SidebarItemKey = "home" | "alerts" | "map" | "chat";

export type SidebarItem = {
  key: SidebarItemKey;
  label: string;
  /** No href means the feature does not exist yet; the row reads בקרוב. */
  href?: string;
};

export const SIDEBAR_ITEMS: readonly SidebarItem[] = [
  { key: "home", label: "בית", href: "/" },
  { key: "alerts", label: "התראות", href: "/alerts" },
  { key: "map", label: "מפה", href: "/map" },
  { key: "chat", label: "צ'אט", href: "/chat" },
];

/**
 * The row that matches the URL, if any.
 * בית covers the feed and property pages; התראות covers `/alerts` (the same rule the old header link used).
 */
export function sidebarCurrent(pathname: string | null): SidebarItemKey | null {
  if (!pathname) return null;
  if (pathname === "/" || pathname.startsWith("/properties")) return "home";
  if (pathname.startsWith("/alerts")) return "alerts";
  if (pathname === "/map" || pathname.startsWith("/map/")) return "map";
  if (pathname === "/chat") return "chat";
  return null;
}
