"use client";

import { useEffect, useId, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { Zap } from "lucide-react";
import {
  animate, AnimatePresence, LayoutGroup, motion,
  useMotionTemplate, useMotionValue, useTransform, type Transition,
} from "motion/react";
import { prefersReducedMotion, usePrefersReducedMotion } from "./use-prefers-reduced-motion";

const pressSpring: Transition = { type: "spring", stiffness: 420, damping: 28 };
const easeOut = [0.22, 1, 0.36, 1] as const;
const MotionNextLink = motion.create(Link);
const formatNumber = new Intl.NumberFormat("en-US");

export function MotionButton({ disabled, ...props }: ComponentProps<typeof motion.button>) {
  const reduced = usePrefersReducedMotion();
  return <motion.button
    transition={pressSpring} {...props} disabled={disabled}
    whileHover={!reduced && !disabled ? { scale: 1.025 } : undefined}
    whileTap={!reduced && !disabled ? { scale: 0.96 } : undefined}
  />;
}

export function MotionLink(props: ComponentProps<typeof MotionNextLink>) {
  const reduced = usePrefersReducedMotion();
  return <MotionNextLink
    transition={pressSpring} {...props}
    whileHover={reduced ? undefined : { y: -1 }}
    whileTap={reduced ? undefined : { scale: 0.96 }}
  />;
}

export function MotionAnchor(props: ComponentProps<typeof motion.a>) {
  const reduced = usePrefersReducedMotion();
  return <motion.a transition={pressSpring} {...props}
    whileHover={reduced ? undefined : { y: -1 }}
    whileTap={reduced ? undefined : { scale: 0.96 }} />;
}

type FilterTab = { id: string; label: string; href: string; icon: ReactNode };

export function SlidingFilterTabs({ tabs, active, onChange }: {
  tabs: readonly FilterTab[];
  active: string;
  onChange: (id: string) => void;
}) {
  const layoutGroup = useId();
  const reduced = usePrefersReducedMotion();
  return (
    <LayoutGroup id={layoutGroup}>
      <nav className="filters category-filters sliding-filters" aria-label="Filter systems">
        {tabs.map(({ id, label, href, icon }) => (
          <Link key={id} href={href} prefetch={false}
            onNavigate={(event) => { event.preventDefault(); onChange(id); }}
            aria-current={id === active ? "page" : undefined}>
            {id === active && <motion.div className="active-filter-pill" aria-hidden="true"
              layoutId={reduced ? undefined : "activeFilterPill"}
              transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 430, damping: 36 }} />}
            <span>{icon}{label}</span>
          </Link>
        ))}
      </nav>
    </LayoutGroup>
  );
}

export function GlowingSystemCard({ children, index = 0 }: { children: ReactNode; index?: number }) {
  const reduced = usePrefersReducedMotion();
  const x = useMotionValue("50%");
  const y = useMotionValue("0%");
  const glow = useMotionTemplate`radial-gradient(240px circle at ${x} ${y}, var(--card-glow), transparent 95%)`;
  return (
    <motion.div className="glowing-system-card motion-reveal"
      initial={reduced ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: reduced ? 0 : 0.38, ease: easeOut, delay: reduced ? 0 : Math.min(index, 5) * 0.055 }}
      whileHover={reduced ? undefined : { y: -4, transition: pressSpring }}
      onPointerMove={(event) => {
        if (reduced || event.pointerType === "touch") return;
        const rect = event.currentTarget.getBoundingClientRect();
        x.set(event.clientX - rect.left + "px");
        y.set(event.clientY - rect.top + "px");
      }}>
      {children}
      <motion.div className="glowing-card-border" style={{ backgroundImage: glow }} aria-hidden="true" />
    </motion.div>
  );
}

export function AnimatedCounter({ value }: { value: number }) {
  const reduced = usePrefersReducedMotion();
  const count = useMotionValue(value);
  const display = useTransform(count, (current) => formatNumber.format(Math.round(current)));
  const started = useRef(false);
  useLayoutEffect(() => {
    if (prefersReducedMotion()) {
      count.set(value);
      started.current = true;
      return;
    }
    if (!started.current) count.set(0);
    started.current = true;
    const animation = animate(count, value, { duration: 0.58, ease: easeOut });
    return () => animation.stop();
  }, [count, reduced, value]);
  return <span className="animated-counter">
    <motion.span aria-hidden="true">{display}</motion.span>
    <span className="sr-only">{formatNumber.format(value)}</span>
  </span>;
}

export function MotionPoints({ value }: { value: number }) {
  const reduced = usePrefersReducedMotion();
  return (
    <motion.span className="chip points" whileHover={reduced ? undefined : { scale: 1.06 }}
      whileTap={reduced ? undefined : { scale: 0.96 }} transition={pressSpring}>
      <Zap size={14} aria-hidden="true" /><AnimatedCounter value={value} /> pts
    </motion.span>
  );
}

export function StaggeredRow({ children, index }: { children: ReactNode; index: number }) {
  const reduced = usePrefersReducedMotion();
  return (
    <motion.tr className="motion-reveal" initial={reduced ? false : { opacity: 0, y: 9 }}
      animate={{ opacity: 1, y: 0 }} transition={{
        duration: reduced ? 0 : 0.32, delay: reduced ? 0 : Math.min(index, 10) * 0.04, ease: easeOut,
      }}>{children}</motion.tr>
  );
}

export function SpringModal({ open, onClose, labelledBy, children }: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const reduced = usePrefersReducedMotion();
  useLayoutEffect(() => {
    const node = dialog.current;
    if (open && node && !node.open) node.showModal();
  }, [open]);
  useEffect(() => {
    const node = dialog.current;
    return () => { if (node?.open) node.close(); };
  }, []);

  return (
    <dialog className="spring-dialog" ref={dialog} aria-labelledby={labelledBy}
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <AnimatePresence onExitComplete={() => { if (!open) dialog.current?.close(); }}>
        {open && (
          <motion.div key="overlay" className="spring-modal-overlay" initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.18 }}
            onClick={(event) => { if (event.currentTarget === event.target) onClose(); }}>
            <motion.div className="panel spring-modal-card"
              initial={reduced ? false : { scale: 0.96, y: 14 }}
              animate={{ scale: 1, y: 0 }}
              exit={reduced ? undefined : { scale: 0.98, y: 8, transition: { duration: 0.16 } }}
              transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 360, damping: 27 }}>
              {children}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </dialog>
  );
}
