"use client";

import { useSyncExternalStore } from "react";

/** The field under a part of the header: "oscuro" takes cream text, "claro" green text. */
export type HeaderTone = "oscuro" | "claro";
type Parte = "logo" | "nav";

const tonos: Record<Parte, HeaderTone | null> = { logo: null, nav: null };
const listeners = new Set<() => void>();

/** For heroes whose background changes while the page is open; null hands it back to the route. */
export function setHeaderTone(parte: Parte, next: HeaderTone | null) {
  if (next === tonos[parte]) return;
  tonos[parte] = next;
  listeners.forEach((l) => l());
}

export function useHeaderTone(parte: Parte) {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => tonos[parte],
    () => null,
  );
}
