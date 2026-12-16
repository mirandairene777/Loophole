import type { ComponentProps } from "react";

export function Badge({ className = "", ...props }: ComponentProps<"span">) {
  return <span data-slot="badge" className={"inline-flex w-fit shrink-0 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-xs font-medium " + className} {...props} />;
}
