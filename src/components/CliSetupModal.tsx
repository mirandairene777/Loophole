"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { cliCommand, cliWorkflow } from "../lib/cli-setup";

type Snippet = "command" | "workflow";

export function CliTrigger({ buttonClassName, trigger = "CLI & CI setup" }: { buttonClassName: string; trigger?: ReactNode }) {
  return <button type="button" className={buttonClassName} onClick={() => document.querySelector<HTMLDialogElement>("#cli-setup")?.showModal()}>{trigger}</button>;
}

export default function CliSetupModal() {
  const id = useId();
  const command = useRef<HTMLPreElement>(null);
  const workflow = useRef<HTMLPreElement>(null);
  const [status, setStatus] = useState<{ snippet: Snippet; copied: boolean } | null>(null);

  async function copy(snippet: Snippet) {
    try {
      await navigator.clipboard.writeText(snippet === "command" ? cliCommand : cliWorkflow);
      setStatus({ snippet, copied: true });
    } catch {
      const element = (snippet === "command" ? command : workflow).current;
      const selection = window.getSelection();
      if (element && selection) {
        const range = document.createRange();
        range.selectNodeContents(element);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setStatus({ snippet, copied: false });
    }
  }

  return (
    <>
      <dialog id="cli-setup" onClose={() => setStatus(null)} aria-labelledby={id + "-title"}
        className="panel tool-dialog">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
          <h2 id={id + "-title"} className="text-base font-semibold">CLI &amp; CI setup</h2>
          <form method="dialog"><button type="submit" className="button">Close</button></form>
        </header>
        <div className="grid gap-5 p-4">
          <section aria-labelledby={id + "-command"}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 id={id + "-command"} className="text-sm font-semibold">Terminal command</h3>
              <button type="button" className="button primary" onClick={() => copy("command")}>
                {status?.snippet === "command" && status.copied ? "Copied" : "Copy command"}
              </button>
            </div>
            <pre ref={command} className="overflow-auto border border-[var(--border)] bg-[var(--bg)] p-3 text-xs text-[var(--green)]"><code>{cliCommand}</code></pre>
          </section>
          <section aria-labelledby={id + "-workflow"}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 id={id + "-workflow"} className="text-sm font-semibold break-all">.github/workflows/loophole-rls.yml</h3>
              <button type="button" className="button" onClick={() => copy("workflow")}>
                {status?.snippet === "workflow" && status.copied ? "Copied" : "Copy workflow"}
              </button>
            </div>
            <pre ref={workflow} className="max-h-72 overflow-auto border border-[var(--border)] bg-[var(--bg)] p-3 text-xs leading-5 text-[var(--text)]"><code>{cliWorkflow}</code></pre>
          </section>
          <p role="status" className={status?.copied === false ? "text-xs text-[var(--yellow)]" : "sr-only"}>
            {status?.copied ? "Copied to clipboard." : status ? "Clipboard unavailable. The snippet is selected for manual copy." : ""}
          </p>
        </div>
      </dialog>
    </>
  );
}
