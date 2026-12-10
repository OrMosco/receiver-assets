import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_SIDEBAR_STATE,
  SIDEBAR_ITEMS,
  SIDEBAR_STORAGE_KEY,
  createSidebarStore,
  nextSidebarState,
  sidebarCurrent,
  sidebarStorageValue,
} from "./sidebar.ts";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("sidebar state", () => {
  it("starts collapsed", () => {
    assert.equal(DEFAULT_SIDEBAR_STATE, "collapsed");
    assert.equal(sidebarStorageValue(null), "collapsed");
    assert.equal(sidebarStorageValue("garbage"), "collapsed");
    assert.equal(sidebarStorageValue("expanded"), "expanded");
  });

  it("flips between the two states", () => {
    assert.equal(nextSidebarState("collapsed"), "expanded");
    assert.equal(nextSidebarState("expanded"), "collapsed");
  });
});

describe("createSidebarStore", () => {
  it("reads the stored choice", () => {
    const storage = memoryStorage({ [SIDEBAR_STORAGE_KEY]: "expanded" });
    assert.equal(createSidebarStore(() => storage).get(), "expanded");
  });

  it("is collapsed with no storage at all (server)", () => {
    assert.equal(createSidebarStore(() => null).get(), "collapsed");
  });

  it("toggles, persists, and notifies subscribers", () => {
    const storage = memoryStorage();
    const store = createSidebarStore(() => storage);
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });

    store.toggle();
    assert.equal(store.get(), "expanded");
    assert.equal(storage.data.get(SIDEBAR_STORAGE_KEY), "expanded");

    store.toggle();
    assert.equal(store.get(), "collapsed");
    assert.equal(storage.data.get(SIDEBAR_STORAGE_KEY), "collapsed");
    assert.equal(calls, 2);

    unsubscribe();
    store.toggle();
    assert.equal(calls, 2);
  });

  it("a new store (next page load) restores the persisted choice", () => {
    const storage = memoryStorage();
    createSidebarStore(() => storage).set("expanded");
    assert.equal(createSidebarStore(() => storage).get(), "expanded");
  });

  it("still toggles in memory when storage throws", () => {
    const store = createSidebarStore(() => ({
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    }));
    assert.equal(store.get(), "collapsed");
    store.toggle();
    assert.equal(store.get(), "expanded");
  });
});

describe("sidebarCurrent", () => {
  it("marks nothing while the path is unknown", () => {
    assert.equal(sidebarCurrent(null), null);
  });

  it("marks home on the feed and on a property", () => {
    assert.equal(sidebarCurrent("/"), "home");
    assert.equal(sidebarCurrent("/properties/12"), "home");
  });

  it("marks התראות on /alerts, like the old header link", () => {
    assert.equal(sidebarCurrent("/alerts"), "alerts");
    assert.equal(sidebarCurrent("/alerts/new"), "alerts");
  });

  it("marks the map and leaves other pages alone", () => {
    assert.equal(sidebarCurrent("/map"), "map");
    assert.equal(sidebarCurrent("/map/12"), "map");
    assert.equal(sidebarCurrent("/mapping"), null);
    assert.equal(sidebarCurrent("/mock/map"), null);
  });

  it("marks צ'אט on /chat", () => {
    assert.equal(sidebarCurrent("/chat"), "chat");
    assert.equal(sidebarCurrent("/chats"), null);
  });
});

describe("SIDEBAR_ITEMS", () => {
  it("lists בית, התראות, מפה, צ'אט in order, with chat linked to /chat", () => {
    assert.deepEqual(
      SIDEBAR_ITEMS.map((item) => item.label),
      ["בית", "התראות", "מפה", "צ'אט"],
    );
    assert.equal(SIDEBAR_ITEMS.find((item) => item.key === "alerts")?.href, "/alerts");
    assert.equal(SIDEBAR_ITEMS.find((item) => item.key === "chat")?.href, "/chat");
  });
});
