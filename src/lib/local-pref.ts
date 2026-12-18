"use client";

import { useSyncExternalStore } from "react";

// A per-browser UI preference kept in localStorage. Read through
// useSyncExternalStore with the fallback as the server snapshot, so the server
// render and hydration agree and the stored value applies right after, with no
// setState-in-effect. Other tabs follow through the "storage" event.
const EVENT = "jedforge:local-pref";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

export function useLocalPref<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T
): [T, (value: T) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      try {
        const stored = localStorage.getItem(key);
        return (allowed as readonly string[]).includes(stored ?? "") ? (stored as T) : fallback;
      } catch {
        return fallback;
      }
    },
    () => fallback
  );
  const set = (next: T) => {
    try {
      localStorage.setItem(key, next);
    } catch {
      // Private mode or storage full: the value still applies until reload.
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [value, set];
}

const noop = () => () => {};

/** False during the server render and hydration, true afterwards. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
