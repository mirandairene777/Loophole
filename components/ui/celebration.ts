"use client";

import { prefersReducedMotion } from "./use-prefers-reduced-motion";

export function burstOrigin(element: HTMLElement | null) {
  if (!element || typeof window === "undefined") return undefined;
  const rect = element.getBoundingClientRect();
  return {
    x: (rect.left + rect.width / 2) / window.innerWidth,
    y: (rect.top + rect.height / 2) / window.innerHeight,
  };
}

export async function celebrate(origin: ReturnType<typeof burstOrigin>, verified = false) {
  if (!origin || prefersReducedMotion()) return;
  try {
    const { default: confetti } = await import("canvas-confetti");
    await confetti({
      origin, particleCount: verified ? 26 : 13, angle: 90, spread: 52,
      startVelocity: verified ? 19 : 12, gravity: 0.9, ticks: 58, scalar: 0.66,
      colors: ["#baf379", "#6cbd90", "#f5d281"], disableForReducedMotion: true,
    });
  } catch {
    // Keep the completed feedback action usable if the visual effect cannot load.
  }
}
