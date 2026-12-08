"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, LogOut, Trophy, UserRound, UserRoundCheck } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { profileUrl, type Profile } from "@/lib/systems";
import { signOut } from "./actions";
import BuilderAvatar from "./BuilderAvatar";
import { usePrefersReducedMotion } from "./ui/use-prefers-reduced-motion";

export default function UserMenu({ profile, displayName, guest }: {
  profile: Profile | null;
  displayName: string;
  guest: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [signOutError, signOutAction, signingOut] = useActionState(signOut, "");
  const wrap = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    function onPointer(event: PointerEvent) {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="user-wrap" ref={wrap}>
      <button type="button" className="user-trigger" aria-label="Open account menu"
        aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((value) => !value)}>
        <BuilderAvatar profile={profile} size={28} />
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="user-menu" role="menu" aria-label="Account"
            initial={reduced ? false : { opacity: 0, y: -6, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? undefined : { opacity: 0, y: -4, transition: { duration: 0.12 } }}
            transition={{ duration: reduced ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}>
            <div className="user-menu-head">
              <strong>{displayName}</strong>
              {profile?.username && <span className="mono">@{profile.username}</span>}
              {guest && <span className="chip guest-badge">Guest Builder</span>}
            </div>
            <div className="user-menu-links">
              {profile?.username && (
                <Link href={profileUrl(profile.username)} role="menuitem" onClick={() => setOpen(false)}>
                  <UserRound size={15} aria-hidden="true" />Profile
                </Link>
              )}
              {guest && (
                <Link href="/login" role="menuitem" onClick={() => setOpen(false)}>
                  <UserRoundCheck size={15} aria-hidden="true" />Claim Account
                </Link>
              )}
              <Link href="/leaderboard" role="menuitem" onClick={() => setOpen(false)}>
                <Trophy size={15} aria-hidden="true" />Leaderboard
              </Link>
            </div>
            <form action={signOutAction} className="user-menu-signout" aria-busy={signingOut}>
              <button type="submit" role="menuitem" disabled={signingOut}>
                <LogOut size={15} aria-hidden="true" />{signingOut ? "Signing out…" : "Sign out on all devices"}
              </button>
              {signOutError && !signingOut && <p className="error" role="alert">{signOutError}</p>}
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
