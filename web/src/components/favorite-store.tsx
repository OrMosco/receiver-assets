"use client";

import { useSyncExternalStore } from "react";
import { FAVORITES_STORAGE_KEY, nextFavoriteIds, parseFavoriteIds } from "@/lib/favorites";

const FAVORITES_CHANGE = "receiver-favorites-change";
const EMPTY: readonly string[] = [];

let cacheRaw: string | null | undefined;
let cacheIds: readonly string[] = EMPTY;

export function readFavoriteIds(): readonly string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (cacheRaw !== undefined && raw === cacheRaw) return cacheIds;
  cacheRaw = raw;
  cacheIds = parseFavoriteIds(raw);
  return cacheIds;
}

function writeFavoriteIds(ids: readonly string[]) {
  const unique = [...new Set(ids)];
  const raw = JSON.stringify(unique);
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, raw);
  } catch {
    return;
  }
  cacheRaw = raw;
  cacheIds = unique;
  window.dispatchEvent(new Event(FAVORITES_CHANGE));
}

/** Replaces the whole list, for the account sync after sign-in. */
export function replaceFavoriteIds(ids: readonly string[]) {
  writeFavoriteIds(ids);
}

export function toggleFavorite(id: string) {
  writeFavoriteIds(nextFavoriteIds(readFavoriteIds(), id));
}

function subscribeFavorites(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(FAVORITES_CHANGE, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(FAVORITES_CHANGE, onChange);
  };
}

function favoriteIdsOnServer(): readonly string[] {
  return EMPTY;
}

export function useFavoriteIds(): readonly string[] {
  return useSyncExternalStore(subscribeFavorites, readFavoriteIds, favoriteIdsOnServer);
}
