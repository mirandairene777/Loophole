"use client";
import ShareReport from "@/components/ShareReport";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { WorkspaceIntent } from "./WorkspaceDialog";
import { analyzeRlsSchema, operations, roles, type CellState } from "../lib/rls-analyzer";

const example = `CREATE TABLE public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  body text NOT NULL
);
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Manage own notes" ON public.notes
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL,
  body text NOT NULL
);
ALTER TABLE public.drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own drafts" ON public.drafts
  FOR SELECT TO authenticated USING (auth.uid() = author_id);
CREATE POLICY "Edit own drafts" ON public.drafts
  FOR UPDATE TO authenticated USING (auth.uid() = author_id);

CREATE TABLE public.saved_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  report jsonb NOT NULL
);`;

const states: Record<CellState, { label: string; legend: string; color: string; description: string }> = {
  OWNER_SCOPED: {
    label: "Owner-scoped", legend: "Safe / owner-scoped", color: "text-[var(--green)] bg-[color-mix(in_srgb,var(--green)_12%,transparent)]",
    description: "The analyzer found a caller identity check tied to a table column.",
  },
  INTENTIONAL_PUBLIC: {
    label: "Intentional public", legend: "Intentional public", color: "text-[var(--blue)] bg-[var(--blue-tint)]",
    description: "A SELECT policy explicitly allows all rows for this role, subject to other applicable restrictions.",
  },
  LOGIC_GAP: {
    label: "Logic gap", legend: "Logic gap", color: "text-[var(--yellow)] bg-[color-mix(in_srgb,var(--yellow)_12%,transparent)]",
    description: "A policy allows broad access, relies on an implicit UPDATE check, or needs manual review.",
  },
  EXPOSED_RLS_OFF: {
    label: "Exposed: RLS off", legend: "Critical leak (RLS off)", color: "text-[var(--red)] bg-[color-mix(in_srgb,var(--red)_12%,transparent)]",
    description: "RLS is disabled. A role with table privileges can access rows without a row policy.",
  },
  DENIED: {
    label: "Denied", legend: "Denied", color: "text-[var(--muted)] bg-[var(--raised)]",
    description: "The schema shows no applicable permissive grant, or a predicate blocks access.",
  },
};

const panel = "panel";
const panelHeader = "flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3";
const button = "button";

function HighlightedSql({ sql }: { sql: string }) {
  const tokens = sql.split(/(--[^\n]*|"(?:[^"]|"")*"|'(?:[^']|'')*'|\b(?:ALTER TABLE|ENABLE ROW LEVEL SECURITY|DROP POLICY IF EXISTS|CREATE POLICY|WITH CHECK|BEGIN|COMMIT|AS|PERMISSIVE|RESTRICTIVE|ON|FOR|SELECT|INSERT|UPDATE|DELETE|ALL|TO|USING|AND)\b)/gi);
  return tokens.map((token, index) => {
    if (index % 2 === 0) return token;
    const color = token.startsWith("--") ? "text-[var(--muted)]" : /^["']/.test(token) ? "text-[var(--green)]" : "text-[var(--blue)]";
    return <span key={index} className={color}>{token}</span>;
  });
}

export default function RlsAnalyzer({ signedIn, onWorkspace }: { signedIn: boolean; onWorkspace: (intent: WorkspaceIntent) => void }) {
  const [sql, setSql] = useState(example);
  const [analyzedSql, setAnalyzedSql] = useState(example);
  const [result, setResult] = useState(() => analyzeRlsSchema(example));
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [diffOpen, setDiffOpen] = useState(false);
  const [diffBusy, setDiffBusy] = useState(false);
  const [diffResult, setDiffResult] = useState("");
  const gutter = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const patchOutput = useRef<HTMLPreElement>(null);
  const pending = sql !== analyzedSql;
  const error = pending ? undefined : result.error;
  const findings = pending ? [] : result.findings;
  const tables = pending ? [] : result.tables;
  const patch = pending ? "" : result.patch;
  const flaggedLines = new Set(findings.map(({ line }) => line));
  if (error) flaggedLines.add(error.line);

  useEffect(() => {
    if (sql === analyzedSql) return;
    const timer = window.setTimeout(() => {
      setResult(analyzeRlsSchema(sql));
      setAnalyzedSql(sql);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [sql, analyzedSql]);

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 2400);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  function changeSql(value: string) {
    setSql(value);
    setCopyState("idle");
  }

  async function compareSchemas(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const before = new FormData(event.currentTarget).get("before");
    setDiffBusy(true);
    setDiffResult("");
    try {
      const response = await fetch("/api/ai/schema-diff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ before, after: sql }),
      });
      const result = await response.json();
      if (!response.ok || typeof result.summary !== "string") {
        throw new Error(typeof result.error === "string" ? result.error : "The comparison could not finish.");
      }
      setDiffResult(result.summary);
    } catch (error) {
      setDiffResult(error instanceof Error ? error.message : "The comparison could not finish.");
    } finally {
      setDiffBusy(false);
    }
  }

  function goToLine(line: number) {
    const field = editor.current;
    if (!field) return;
    const lines = sql.split("\n");
    const start = lines.slice(0, line - 1).reduce((offset, text) => offset + text.length + 1, 0);
    field.focus();
    field.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    field.scrollTop = Math.max(0, (line - 3) * 24);
    if (gutter.current) gutter.current.scrollTop = field.scrollTop;
  }

  async function copyPatch() {
    try {
      await navigator.clipboard.writeText(patch);
      setCopyState("copied");
    } catch {
      const selection = window.getSelection();
      if (selection && patchOutput.current) {
        const range = document.createRange();
        range.selectNodeContents(patchOutput.current);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setCopyState("failed");
    }
  }

  return (
    <section id="rls-analyzer" aria-labelledby="rls-title" className="audit-workbench">
      <header className="panel tool-header flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 id="rls-title" className="text-xl font-semibold sm:text-2xl">Policy &amp; Schema Audit</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {!pending && !error && tables.length > 0 && <ShareReport title="RLS policy review" summary={tables.length + " tables checked. " + findings.length + " findings.\n" + findings.map(f => f.message).join("\n")} />}
          <button className={button} onClick={() => changeSql("CREATE TABLE public.invoices (id uuid PRIMARY KEY, owner_id uuid, amount numeric);")} type="button">Invoices</button>
          <button className={button} onClick={() => changeSql(example)} type="button">Load example</button>
          <button className={button} onClick={() => onWorkspace({ kind: "history" })} type="button">Workspace history</button>
          <button className="button primary" onClick={() => onWorkspace({ kind: "rls", sql })} type="button" disabled={pending || !sql.trim() || Boolean(error)}>Save to workspace history</button>
          {signedIn ? <button className={button} onClick={() => setDiffOpen(!diffOpen)} type="button"
            aria-expanded={diffOpen} aria-controls="schema-diff">AI Schema Diff</button>
            : <a className={button} href="/login">Sign in for AI Schema Diff</a>}
          <button className={button} onClick={() => changeSql("")} type="button" disabled={!sql}>Clear</button>
        </div>
      </header>

      <form id="schema-diff" hidden={!diffOpen} onSubmit={compareSchemas} className="panel mt-4 space-y-3 p-4">
        <label className="block text-sm font-semibold" htmlFor="previous-schema">Previous PostgreSQL schema</label>
        <p className="text-xs text-[var(--muted)]">Gemini compares this schema with the current editor. Keep credentials and private data out of both inputs.</p>
        <textarea id="previous-schema" name="before" required maxLength={40_000} rows={6} spellCheck={false}
          disabled={diffBusy} className="w-full rounded border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-sm" />
        <button className={button} type="submit" disabled={diffBusy || !sql.trim() || sql.length > 40_000}>Compare schemas</button>
        {sql.length > 40_000 && <p className="text-xs">Limit the current schema to 40,000 characters to compare it.</p>}
        <p role="status" className="whitespace-pre-wrap text-sm">{diffBusy ? "Comparing schemas…" : diffResult}</p>
      </form>

      <div className="audit-grid grid items-start gap-4 pt-4">
        <div className={panel}>
          <div className={panelHeader}>
            <h2 className="text-sm font-semibold"><label htmlFor="rls-sql">PostgreSQL schema</label></h2>
            <span role="status" className={`text-xs ${error ? "text-[var(--red)]" : pending ? "text-[var(--muted)]" : "text-[var(--green)]"}`}>
              {pending ? "PARSING…" : error ? "SYNTAX ERROR" : sql.trim() ? "AST VALID" : "AWAITING SQL"}
            </span>
          </div>
          <div className="flex bg-[var(--bg)]">
            <div aria-hidden="true" ref={gutter} className="h-[27rem] shrink-0 overflow-hidden border-r border-[var(--border)] px-2 py-3 text-right text-xs leading-6 text-[var(--muted)]">
              {sql.split("\n").map((_, index) => (
                <div key={index} className={flaggedLines.has(index + 1) ? "font-bold text-[var(--yellow)]" : undefined}>{index + 1}</div>
              ))}
            </div>
            <textarea id="rls-sql" ref={editor} value={sql} onChange={(event) => changeSql(event.target.value)}
              onScroll={(event) => { if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop; }}
              wrap="off" spellCheck={false} autoCapitalize="off" autoComplete="off" aria-invalid={Boolean(error)}
              aria-describedby={error || findings.length ? "rls-findings" : undefined}
              placeholder="Paste CREATE TABLE and CREATE POLICY statements…"
              className="h-[27rem] min-w-0 flex-1 resize-none overflow-auto bg-transparent px-3 py-3 tool-code text-xs leading-6 text-[var(--text)] placeholder:text-[var(--muted)] focus-visible:outline-[var(--blue)]" />
          </div>
          {(error || findings.length > 0) && (
            <ul id="rls-findings" className="max-h-48 space-y-2 overflow-auto border-t border-[var(--border)] p-3 text-xs" aria-live="polite">
              {error && <li><button type="button" onClick={() => goToLine(error.line)} className="text-left text-[var(--red)] hover:underline">Line {error.line} · {error.message}</button></li>}
              {findings.map((finding) => (
                <li key={`${finding.line}-${finding.message}`}>
                  <button type="button" onClick={() => goToLine(finding.line)} className={`text-left hover:underline ${finding.state === "EXPOSED_RLS_OFF" ? "text-[var(--red)]" : "text-[var(--yellow)]"}`}>
                    Line {finding.line} · {finding.message}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid min-w-0 gap-4">
          <div className={panel}>
            <div className={panelHeader}>
              <h2 className="text-sm font-semibold">Access Matrix</h2>
              {!pending && !error && <span role="status" className={`text-xs ${findings.length ? "text-[var(--yellow)]" : "text-[var(--muted)]"}`}>{findings.length} security {findings.length === 1 ? "finding" : "findings"}</span>}
            </div>
            <details className="border-b border-[var(--border)] px-4 py-2 text-xs text-[var(--text)]">
              <summary className="cursor-pointer py-1 text-[var(--text)] hover:text-[var(--green)]">How to read the matrix</summary>
              <dl className="space-y-2 py-3">
                {Object.values(states).map(({ label, description }) => (
                  <div key={label}><dt className="font-semibold uppercase text-[var(--text)]">{label}</dt><dd className="mt-0.5">{description}</dd></div>
                ))}
              </dl>
              <p className="pb-3">These results describe the pasted policies. Table grants, role inheritance, and runtime behavior can change effective access.</p>
            </details>
            <ul aria-label="Result legend" className="flex flex-wrap gap-x-4 gap-y-2 border-b border-[var(--border)] px-4 py-3 text-[10px] font-semibold uppercase">
              {Object.values(states).map(({ legend, color }) => <li className={color.split(" ")[0]} key={legend}>● {legend}</li>)}
            </ul>
            {tables.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[36rem] text-left text-xs">
                  <thead className="bg-[var(--bg)] text-[var(--text)]">
                    <tr>{["TABLE / ROLE", ...operations].map((column) => <th scope="col" key={column} className="px-3 py-2">{column}</th>)}</tr>
                  </thead>
                  {tables.map((table) => (
                    <tbody key={table.name} className="border-t border-[var(--border)]">
                      <tr><th scope="rowgroup" colSpan={5} className="bg-[var(--raised)] px-3 py-2 font-semibold">{table.name}</th></tr>
                      {roles.map((role) => (
                        <tr key={role} className="border-t border-[var(--border)]">
                          <th scope="row" className="px-3 py-2 font-normal text-[var(--text)]">{role}</th>
                          {operations.map((operation) => {
                            const state = states[table.cells[role][operation]];
                            return <td key={operation} className="px-2 py-2"><span className={`inline-block px-1.5 py-1 text-[10px] font-semibold uppercase ${state.color}`}>{state.label}</span></td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              </div>
            ) : <p className="px-4 py-6 text-xs text-[var(--muted)]">{pending ? "Analyzing schema…" : error ? "Resolve the syntax error to see policy results." : sql.trim() ? "No tables or policies found." : "Paste a schema or load the example to see policy results."}</p>}
          </div>

          <div className={panel}>
            <div className={panelHeader}>
              <h2 className="text-sm font-semibold">Fix Migration</h2>
              <button className="button primary" onClick={copyPatch} disabled={!patch} type="button">
                {copyState === "copied" ? "Copied" : "Copy migration"}
              </button>
            </div>
            <div className="min-h-24 bg-[var(--bg)]">
              {patch ? <pre ref={patchOutput} aria-label="Generated SQL patch" className="tool-code max-h-80 overflow-auto px-4 py-3 tool-code text-xs leading-6 text-[var(--text)]"><code><HighlightedSql sql={patch} /></code></pre>
                : <p className="px-4 py-5 text-xs text-[var(--muted)]">No patch to display.</p>}
              <span role="status" className={copyState === "failed" ? "block px-4 pb-3 text-xs text-[var(--yellow)]" : "sr-only"}>
                {copyState === "failed" ? "Clipboard unavailable. The patch is selected for manual copy." : copyState === "copied" ? "Patch copied." : ""}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
