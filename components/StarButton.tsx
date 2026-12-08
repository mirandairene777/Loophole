"use client";

import { useOptimistic, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { saveSystemStar } from "@/app/star-actions";
import { loginUrl } from "@/lib/navigation";
import type { System } from "@/lib/systems";
import { usePrefersReducedMotion } from "./ui/use-prefers-reduced-motion";

const demoKey = "loophole:demo-stars";

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(demoKey, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(demoKey, listener);
  };
}

function readDemoStars() {
  try {
    return window.localStorage.getItem(demoKey) ?? "";
  } catch {
    return "";
  }
}

export function useDemoStars() {
  return useSyncExternalStore(subscribe, readDemoStars, () => "").split(",").filter(Boolean);
}

export default function StarButton({ system, signedIn, onOptimisticStar, onError }: {
  system: System;
  signedIn: boolean;
  onOptimisticStar?: (id: string, starred: boolean) => void;
  onError?: (message: string) => void;
}) {
  const demoStars = useDemoStars();
  const pathname = usePathname();
  const initial = system.demo ? demoStars.includes(system.id) : Boolean(system.starred);
  const [starred, setStarred] = useOptimistic(initial);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const reduced = usePrefersReducedMotion();
  const count = Math.max(0, (system.star_count ?? 0) + Number(starred) - Number(system.demo ? false : initial));

  function toggle() {
    setError("");
    if (system.demo) {
      try {
        const saved = new Set(readDemoStars().split(",").filter(Boolean));
        if (starred) saved.delete(system.id);
        else saved.add(system.id);
        window.localStorage.setItem(demoKey, [...saved].join(","));
        window.dispatchEvent(new Event(demoKey));
      } catch {
        (onError ?? setError)("Could not save this star in your browser.");
      }
      return;
    }
    startTransition(async () => {
      setStarred(!starred);
      onOptimisticStar?.(system.id, !starred);
      try {
        const result = await saveSystemStar(system.id, !starred);
        if (result) (onError ?? setError)(result);
      } catch {
        (onError ?? setError)("Could not save this star. Try again.");
      }
    });
  }

  const label = <><span aria-hidden="true">{starred ? "★" : "☆"}</span>
    {starred ? "Starred" : "Star"} <span className="mono">· {count}</span></>;
  return (
    <div className="star-control">
      {signedIn || system.demo ? (
        <motion.button type="button" className="star-button" aria-pressed={starred}
          disabled={pending} whileTap={reduced ? undefined : { scale: 0.92 }}
          transition={{ type: "spring", stiffness: 500, damping: 28 }} onClick={toggle}>
          {label}
        </motion.button>
      ) : (
        <Link className="star-button" href={loginUrl(pathname)} aria-label={`Sign in to star this system, ${count} stars`}>
          {label}
        </Link>
      )}
      {error && <p className="star-error" role="alert">{error}</p>}
    </div>
  );
}
