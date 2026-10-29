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

export type SidebarItemKey = "home" | "saved" | "map" | "chat";

export type SidebarItem = {
  key: SidebarItemKey;
  label: string;
  /** No href means the feature does not exist yet; the row reads בקרוב. */
  href?: string;
};

export const SIDEBAR_ITEMS: readonly SidebarItem[] = [
  { key: "home", label: "בית", href: "/" },
  { key: "saved", label: "מעקבים", href: "/?saved=1" },
  { key: "map", label: "מפה", href: "/map" },
  { key: "chat", label: "צ'אט" },
];

/** The row that matches the URL, if any. `/?saved=1` is מעקבים, not בית. */
export function sidebarCurrent(pathname: string | null, search: string): SidebarItemKey | null {
  if (!pathname) return null;
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const saved = new URLSearchParams(raw).get("saved") === "1";
  if (pathname === "/") return saved ? "saved" : "home";
  if (pathname === "/map" || pathname.startsWith("/map/")) return "map";
  return null;
}
