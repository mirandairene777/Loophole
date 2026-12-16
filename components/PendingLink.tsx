"use client";
import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";

function Pending() {
  const {pending} = useLinkStatus();
  return pending ? <span className="nav-pending" role="status" aria-label="Opening page" /> : null;
}

export default function PendingLink({children,...props}:ComponentProps<typeof Link>) {
  return <Link {...props} onClick={event => {
    props.onClick?.(event);
    if (props.href === "/stress" && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      window.dispatchEvent(new CustomEvent("compose"));
    }
  }}>{children}<Pending /></Link>;
}
