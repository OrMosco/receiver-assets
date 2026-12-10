"use client";

import { useSyncExternalStore } from "react";
import {
  CONVERSATIONS_CHANGE,
  localConversationStore,
  type ConversationMeta,
  type ConversationStore,
} from "@/lib/site-chat/conversations";

/**
 * Phase-1 hook over the local ConversationStore. Phase 2 can swap the store
 * implementation without changing this subscription shape.
 */
export function getConversationStore(): ConversationStore {
  return localConversationStore;
}

const EMPTY: ConversationMeta[] = [];
let cacheKey = "";
let cache: ConversationMeta[] = EMPTY;

function readList(): ConversationMeta[] {
  const list = localConversationStore.list();
  const key = JSON.stringify(list);
  if (key === cacheKey) return cache;
  cacheKey = key;
  cache = list;
  return cache;
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CONVERSATIONS_CHANGE, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CONVERSATIONS_CHANGE, onChange);
  };
}

export function useConversationList(): ConversationMeta[] {
  return useSyncExternalStore(subscribe, readList, () => EMPTY);
}

const subscribeToHydration = () => () => {};

export function useChatHydrated() {
  return useSyncExternalStore(subscribeToHydration, () => true, () => false);
}
