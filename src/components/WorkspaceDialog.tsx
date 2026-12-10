"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { UsageSnapshot } from "../lib/billing-predictor";

export type WorkspaceIntent = { kind: "history"; workspaceId?: string }
  | { kind: "rls"; sql: string }
  | { kind: "billing"; snapshot: UsageSnapshot; projectName?: string };

interface Workspace { id: string; name: string; role: "owner" | "member" }
interface History { id: string; project_name: string; snapshot_type: "rls_audit" | "billing_forecast"; critical_count: number; projected_overage_usd: number; created_at: string }
const button = "button";
const input = "min-w-0 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs focus-visible:outline-[var(--blue)]";
const label = "grid gap-1 text-xs text-[var(--text)]";
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

async function send<T>(path: string, data: object): Promise<T> {
  const result = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const json = await result.json();
  if (!result.ok) throw new Error(typeof json.error === "string" ? json.error : "The workspace request could not finish.");
  return json as T;
}

export default function WorkspaceDialog({ intent, signedIn, onClose }: { intent: WorkspaceIntent; signedIn: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selected, setSelected] = useState(intent.kind === "history" ? intent.workspaceId ?? "" : "");
  const [accountId, setAccountId] = useState("");
  const [history, setHistory] = useState<History[]>([]);
  const [details, setDetails] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const workspace = workspaces.find((entry) => entry.id === selected);
  function request<T>(action: string, payload: object = {}, id = selected) {
    return send<T>("/api/workspaces", { action, workspaceId: id, ...payload });
  }

  async function loadHistory(id: string) {
    const data = await request<{ history: History[] }>("history", {}, id);
    setHistory(data.history);
  }

  async function loadList(preferred = selected) {
    const data = await request<{ workspaces: Workspace[]; userId: string }>("list");
    setWorkspaces(data.workspaces);
    setAccountId(data.userId);
    const next = data.workspaces.find((entry) => entry.id === preferred) ?? data.workspaces[0];
    setSelected(next?.id ?? "");
    if (next) await loadHistory(next.id);
    else setHistory([]);
  }

  async function perform(work: () => Promise<void>) {
    setBusy(true);
    setStatus("");
    try { await work(); }
    catch (error) { setStatus(error instanceof Error ? error.message : "The workspace request could not finish."); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    dialog.current?.showModal();
    if (signedIn) void perform(() => loadList());
    // Initial load only; selection changes are handled by the selector.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get("name");
    void perform(async () => {
      const { id } = await request<{ id: string }>("create", { name });
      await loadList(id);
      setStatus("Workspace created.");
    });
  }

  function saveSnapshot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (intent.kind !== "rls" && intent.kind !== "billing") return;
    const projectName = new FormData(event.currentTarget).get("project");
    const payload = intent.kind === "rls" ? { snapshotType: "rls_audit", sql: intent.sql } : { snapshotType: "billing_forecast", snapshot: intent.snapshot };
    void perform(async () => {
      await request("save_snapshot", { projectName, ...payload });
      await loadHistory(selected);
      setStatus("Snapshot saved to workspace history.");
    });
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="workspace-dialog-title"
      className="panel tool-dialog">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4">
        <h2 id="workspace-dialog-title" className="text-sm font-semibold">{workspace?.name ?? "Workspaces"}</h2>
        <form method="dialog"><button type="submit" className={button}>Close</button></form>
      </header>
      <div className="grid gap-5 p-4 sm:p-5">
        {!signedIn ? <a className={`${button} justify-self-start`} href="/login">Sign in to continue</a> : <>
          <div className="flex flex-wrap items-end gap-2">
            {workspaces.length > 0 && <label className={label}>Workspace
              <select aria-label="Workspace" value={selected} disabled={busy} className={input} onChange={(event) => {
                const id = event.target.value;
                setSelected(id); setHistory([]); setDetails(null);
                void perform(() => loadHistory(id));
              }}>{workspaces.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>
            </label>}
            <button type="button" disabled={busy} className={button} onClick={() => perform(() => loadList())}>Refresh</button>
          </div>
          <form onSubmit={create} className="flex flex-wrap items-end gap-2">
            <label className={label}>New workspace name<input name="name" required maxLength={120} className={input} /></label>
            <button type="submit" disabled={busy} className={button}>Create workspace</button>
          </form>
          {accountId && <p className="break-all text-[11px] text-[var(--muted)]">Your account ID for workspace sharing · {accountId}</p>}

          {workspace && <>
            {(intent.kind === "rls" || intent.kind === "billing") && <form onSubmit={saveSnapshot} className="flex flex-wrap items-end gap-2">
              <label className={label}>Project name<input name="project" maxLength={120} required className={input} defaultValue={intent.kind === "billing" ? intent.projectName : ""} /></label>
              <button type="submit" disabled={busy} className="button primary">Save snapshot</button>
            </form>}
            {workspace.role === "owner" && <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const userId = new FormData(form).get("account");
              void perform(async () => { await request("add_member", { userId }); form.reset(); setStatus("Teammate added."); });
            }}>
              <label className={label}>Teammate’s Loophole account ID<input name="account" required maxLength={36} className={input} /></label>
              <button type="submit" disabled={busy} className={button}>Add teammate</button>
            </form>}
            <section className="grid gap-2 border border-[var(--border)] p-3" aria-label="Workspace history">
              <h3 className="text-xs font-semibold">WORKSPACE HISTORY FEED</h3>
              {!history.length && <p className="text-xs text-[var(--muted)]">No saved snapshots yet.</p>}
              {history.map((entry) => <div key={entry.id} className="border-t border-[var(--border)] pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <p>{entry.project_name} · {entry.snapshot_type === "rls_audit" ? "RLS audit" : money.format(entry.projected_overage_usd)} · {entry.critical_count} critical · {new Date(entry.created_at).toLocaleDateString()}</p>
                  <button type="button" disabled={busy} className={button} onClick={() => {
                    if (details?.id === entry.id) setDetails(null);
                    else void perform(async () => {
                      const record = await request<{ summary: unknown }>("snapshot", { snapshotId: entry.id });
                      setDetails({ id: entry.id, text: JSON.stringify(record.summary, null, 2) });
                    });
                  }}>{details?.id === entry.id ? "Hide" : "View"}</button>
                </div>
                {details?.id === entry.id && <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap bg-[var(--bg)] p-2 text-xs">{details.text}</pre>}
              </div>)}
            </section>
          </>}
        </>}
        <p role="status" className="text-xs text-[var(--yellow)]">{busy ? "Working…" : status}</p>
      </div>
    </dialog>
  );
}
