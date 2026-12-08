"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck, Bell, Bug, Check, CheckCircle2, Handshake, type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { AppNotification, AppNotificationType } from "@/lib/data";
import { createClient } from "@/utils/supabase/client";
import { MotionButton } from "./ui/motion-primitives";
import { usePrefersReducedMotion } from "./ui/use-prefers-reduced-motion";

export type NotificationItem = AppNotification & { time: string };

const icons: Record<AppNotificationType, { icon: LucideIcon; tone: string }> = {
  new_loophole: { icon: Bug, tone: "orange" },
  loophole_verified: { icon: BadgeCheck, tone: "green" },
  collab_request: { icon: Handshake, tone: "blue" },
  collab_accepted: { icon: CheckCircle2, tone: "green" },
};

export default function NotificationBell({ initial, userId }: {
  initial: NotificationItem[];
  userId: string;
}) {
  const [items, setItems] = useState(initial);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const unread = items.filter((item) => !item.is_read).length;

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

  async function markRead(id: string) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, is_read: true } : item));
    await createClient().from("notifications").update({ is_read: true }).eq("id", id);
  }

  async function markAllRead() {
    setItems((current) => current.map((item) => ({ ...item, is_read: true })));
    await createClient().from("notifications").update({ is_read: true })
      .eq("user_id", userId).eq("is_read", false);
  }

  return (
    <div className="notification-wrap" ref={wrap}>
      <MotionButton type="button" className="nav-icon" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((value) => !value)}>
        <Bell size={17} aria-hidden="true" />
        {unread > 0 && <span className="unread-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
      </MotionButton>
      <AnimatePresence>
        {open && (
          <motion.div className="notif-menu" role="menu" aria-label="Notifications"
            initial={reduced ? false : { opacity: 0, y: -6, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? undefined : { opacity: 0, y: -4, transition: { duration: 0.12 } }}
            transition={{ duration: reduced ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}>
            <div className="notif-head">
              <h2>Notifications</h2>
              <button type="button" className="notif-mark" onClick={markAllRead} disabled={unread === 0}>
                <Check size={13} aria-hidden="true" />Mark all as read
              </button>
            </div>
            <div className="notif-list">
              {items.length === 0 && <p className="notif-empty">No notifications yet.<br />Loophole checks and collab offers will show up here.</p>}
              {items.map((item) => {
                const { icon: Icon, tone } = icons[item.type] ?? icons.new_loophole;
                return (
                  <Link key={item.id} href={item.link} role="menuitem" className={"notif-item" + (item.is_read ? "" : " is-unread")}
                    onClick={() => { void markRead(item.id); setOpen(false); }}>
                    <span className={"notif-icon " + tone}><Icon size={15} aria-hidden="true" /></span>
                    <span className="notif-copy">
                      <span className="notif-message">{item.message}</span>
                      <span className="notif-time">{item.time}</span>
                    </span>
                    <span className="notif-dot" aria-label={item.is_read ? "Read" : "Unread"} />
                  </Link>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
