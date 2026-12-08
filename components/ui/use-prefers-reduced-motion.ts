"use client";

import { useSyncExternalStore } from "react";

let query: MediaQueryList | undefined;

function getQuery() {
  return (query ??= window.matchMedia("(prefers-reduced-motion: reduce)"));
}

function subscribe(onChange: () => void) {
  const media = getQuery();
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function prefersReducedMotion() {
  return getQuery().matches;
}

function getServerSnapshot() {
  // Match the server markup during hydration. CSS respects the preference on first paint.
  return false;
}

export function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribe, prefersReducedMotion, getServerSnapshot);
}
