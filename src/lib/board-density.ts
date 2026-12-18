"use client";

import { useLocalPref } from "@/lib/local-pref";

// Board card density (UX review #13), remembered per browser.
export type BoardDensity = "comfortable" | "compact";

const DENSITIES = ["comfortable", "compact"] as const;

export function useBoardDensity(): [BoardDensity, (d: BoardDensity) => void] {
  return useLocalPref<BoardDensity>("jedforge:board-density", DENSITIES, "comfortable");
}
