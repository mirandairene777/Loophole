"use client";
import Link from "@/components/PendingLink";
import { usePathname } from "next/navigation";

export default function StudioTabs() {
  const path = usePathname();
  return <nav className="studio-tabs" aria-label="Studio">
    {[["/stress","AI Stress-Tester"],["/scanner","SQL & GitHub"],["/audit","Policy matrix"],["/billing","Speedometer"],["/scanner#pricing","Pro"]].map(([url,label]) =>
      <Link prefetch={true} key={url} href={url} aria-current={path === url ? "page" : undefined}>{label}</Link>)}
  </nav>;
}
