"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { PlanTier, UsageSnapshot } from "../lib/billing-predictor";

export type WorkspaceIntent = { kind: "history"; workspaceId?: string }
  | { kind: "rls"; sql: string }
  | { kind: "billing"; snapshot: UsageSnapshot; projectName?: string }
  | { kind: "schedule"; projectRef: string; projectName: string; planTier: PlanTier; threshold: number; webhookUrl: string; baseline?: UsageSnapshot };

interface Workspace { id: string; name: string; plan: "free" | "indie" | "pro"; role: "owner" | "member"; subscription_status: string }
interface History { id: string; project_name: string; snapshot_type: "rls_audit" | "billing_forecast"; critical_count: number; projected_overage_usd: number; created_at: string }
interface Monitor {
  id: string; project_ref: string; project_name: string; schedule_enabled: boolean; has_saved_token: boolean;
  last_status: string | null; check_overdue: boolean;
  last_delivery_status: "sending" | "sent" | "rejected" | "uncertain" | null;
  last_delivery_reason: "rate_limited" | "destination_rejected" | "delivery_unconfirmed" | null;
}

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
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [details, setDetails] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const workspace = workspaces.find((entry) => entry.id === selected);
  const pro = workspace?.plan === "pro";
  const paid = pro || workspace?.plan === "indie";
  const owner = workspace?.role === "owner";

  function request<T>(action: string, payload: object = {}, id = selected) {
    return send<T>("/api/workspaces", { action, workspaceId: id, ...payload });
  }

  async function loadHistory(id: string) {
    const data = await request<{ history: History[]; monitors: Monitor[] }>("history", {}, id);
    setHistory(data.history);
    setMonitors(data.monitors);
  }

  async function loadWorkspace(entry?: Workspace) {
    if (entry && entry.plan !== "free") { await loadHistory(entry.id); return; }
    setHistory([]);
    setMonitors(entry?.role === "owner" ? (await request<{ monitors: Monitor[] }>("monitors", {}, entry.id)).monitors : []);
  }

  async function loadList(preferred = selected) {
    const data = await request<{ workspaces: Workspace[]; userId: string }>("list");
    setWorkspaces(data.workspaces);
    setAccountId(data.userId);
    const next = data.workspaces.find((entry) => entry.id === preferred) ?? data.workspaces[0];
    setSelected(next?.id ?? "");
    await loadWorkspace(next);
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

  function checkout(plan: "indie" | "pro" | "portal") {
    void perform(async () => {
      const result = await send<{ url: string } | { priceId: string; customData: Record<string, string> }>("/api/paddle/checkout", {
        workspaceId: selected, mode: plan === "portal" ? "portal" : "upgrade", plan,
      });
      if ("url" in result) {
        window.location.assign(result.url);
        return;
      }
      const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
      const environment = process.env.NEXT_PUBLIC_PADDLE_ENV;
      if (!token || (environment !== "sandbox" && environment !== "production")) throw new Error("Workspace checkout is unavailable.");
      const { initializePaddle } = await import("@paddle/paddle-js");
      const paddle = await initializePaddle({ token, environment });
      if (!paddle) throw new Error("Checkout could not be loaded. Try again.");
      const successUrl = new URL("/billing", window.location.origin);
      successUrl.searchParams.set("workspace", selected);
      dialog.current?.close();
      paddle.Checkout.open({ items: [{ priceId: result.priceId, quantity: 1 }], customData: result.customData,
        settings: { displayMode: "overlay", successUrl: successUrl.toString() } });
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

  function saveSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (intent.kind !== "schedule") return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const projectRef = String(values.get("ref")).trim();
    const accessToken = String(values.get("pat")).trim() || undefined;
    const webhookUrl = String(values.get("url")).trim();
    const secret = form.elements.namedItem("pat");
    if (secret instanceof HTMLInputElement) secret.value = "";
    void perform(async () => {
      await request("schedule", {
        projectRef, accessToken, webhookUrl, projectName: String(values.get("project")).trim() || projectRef,
        planTier: values.get("plan"), threshold: Number(values.get("threshold")),
        baseline: values.has("baseline") ? intent.baseline : undefined,
      });
      await loadHistory(selected);
      setStatus("Scheduled checks enabled.");
    });
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="workspace-dialog-title"
      className="panel tool-dialog">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4">
        <h2 id="workspace-dialog-title" className="text-sm font-semibold">{workspace?.name ?? "Workspace plans"}</h2>
        <form method="dialog"><button type="submit" className={button}>Close</button></form>
      </header>
      <div className="grid gap-5 p-4 sm:p-5">
        {!pro && <div className="grid gap-3 sm:grid-cols-3">
          <section className="border border-[var(--border)] p-3 text-xs leading-6">
            <h3 className="font-semibold text-[var(--text)]">FREE · $0</h3>
            <p className="text-[var(--muted)]">Unlimited static RLS audits, local CLI and CI, on-demand billing forecasts, and manual webhook tests.</p>
          </section>
          <section className="border border-[var(--border)] p-3 text-xs leading-6">
            <h3 className="font-semibold text-[var(--text)]">INDIE · $9/MO</h3>
            <p className="text-[var(--muted)]">Save and revisit audit reports and billing forecasts in your workspace.</p>
          </section>
          <section className="border border-[var(--blue-border)] p-3 text-xs leading-6">
            <h3 className="font-semibold text-[var(--green)]">TEAM · $29/MO</h3>
            <p className="text-[var(--text)]">Scheduled Supabase checks, automatic Slack and Discord alerts, encrypted PAT vault, and shared audit and forecast history.</p>
          </section>
        </div>}
        {!signedIn ? <a className={`${button} justify-self-start`} href="/login">Sign in to continue</a> : <>
          <div className="flex flex-wrap items-end gap-2">
            {workspaces.length > 0 && <label className={label}>Workspace
              <select aria-label="Workspace" value={selected} disabled={busy} className={input} onChange={(event) => {
                const id = event.target.value;
                setSelected(id); setHistory([]); setMonitors([]); setDetails(null);
                void perform(() => loadWorkspace(workspaces.find((entry) => entry.id === id)));
              }}>{workspaces.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.plan.toUpperCase()}</option>)}</select>
            </label>}
            <button type="button" disabled={busy} className={button} onClick={() => perform(() => loadList())}>Refresh</button>
            {workspace && owner && (workspace.subscription_status !== "inactive" && workspace.subscription_status !== "canceled" ? (
              <button type="button" disabled={busy} className="button primary" onClick={() => checkout("portal")}>Manage Subscription</button>
            ) : <>
              <button type="button" disabled={busy} className="button primary" onClick={() => checkout("indie")}>Upgrade to Indie ($9/mo)</button>
              <button type="button" disabled={busy} className="button primary" onClick={() => checkout("pro")}>Upgrade to Team ($29/mo)</button>
            </>)}
            {workspace && !owner && !pro && <p className="text-xs text-[var(--muted)]">The workspace owner manages the subscription.</p>}
          </div>
          <form onSubmit={create} className="flex flex-wrap items-end gap-2">
            <label className={label}>New workspace name<input name="name" required maxLength={120} className={input} /></label>
            <button type="submit" disabled={busy} className={button}>Create workspace</button>
          </form>
          {accountId && <p className="break-all text-[11px] text-[var(--muted)]">Your account ID for workspace sharing · {accountId}</p>}

          {paid && <>
            {(intent.kind === "rls" || intent.kind === "billing") && <form onSubmit={saveSnapshot} className="flex flex-wrap items-end gap-2">
              <label className={label}>Project name<input name="project" maxLength={120} required className={input} defaultValue={intent.kind === "billing" ? intent.projectName : ""} /></label>
              <button type="submit" disabled={busy} className="button primary">Save snapshot</button>
            </form>}
            {intent.kind === "schedule" && (pro && owner ? <form onSubmit={saveSchedule} className="grid gap-3 border border-[var(--border)] p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}>Supabase project ref<input name="ref" defaultValue={intent.projectRef} pattern="[a-z0-9]{20}" required className={input} /></label>
                <label className={label}>Project name<input name="project" defaultValue={intent.projectName} maxLength={120} className={input} /></label>
                <label className={label}>Scoped read-only PAT<input name="pat" type="password" minLength={16} maxLength={2048} autoComplete="off" className={input} /></label>
                <label className={label}>Webhook URL<input name="url" type="password" defaultValue={intent.webhookUrl} maxLength={2048} required autoComplete="off" className={input} /></label>
                <label className={label}>Supabase plan<select aria-label="Supabase plan" name="plan" defaultValue={intent.planTier} className={input}><option value="free">Free</option><option value="pro">Pro</option></select></label>
                <label className={label}>Alert threshold (%)<input name="threshold" type="number" min={50} max={95} defaultValue={intent.threshold} required className={input} /></label>
              </div>
              {intent.baseline && <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="baseline" defaultChecked />Use the current manual snapshot as this cycle’s baseline</label>}
              <p className="text-[11px] text-[var(--muted)]">Checks are scheduled daily at midnight UTC. Loophole encrypts this PAT. Leave it blank to reuse the saved token for this project.</p>
              <button type="submit" disabled={busy} className="button primary justify-self-start">Enable scheduled alerts</button>
            </form> : <p className="text-xs text-[var(--muted)]">{pro ? "The workspace owner manages scheduled monitors." : "Scheduled monitors require Team."}</p>)}
            {pro && owner && <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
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
          {monitors.length > 0 && <section className="grid gap-2 border border-[var(--border)] p-3">
            <h3 className="text-xs font-semibold">SCHEDULED MONITORS</h3>
            {monitors.map((monitor) => <div key={monitor.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p>{monitor.project_name} · {monitor.schedule_enabled && workspace?.plan === "pro" ? "daily" : "paused"} · {monitor.last_status ?? "pending"} · {monitor.has_saved_token ? "token saved" : "no token"}
                {pro && monitor.check_overdue && " · check overdue"}
                {monitor.last_delivery_status === "sent" && " · last alert delivered"}
                {monitor.last_delivery_status === "rejected" && (monitor.last_delivery_reason === "rate_limited"
                  ? " · alert rate limited" : " · alert rejected by destination")}
                {(monitor.last_delivery_status === "uncertain" || monitor.last_delivery_status === "sending") && " · alert delivery unconfirmed"}
              </p>
              <div className="flex flex-wrap gap-2">
                {monitor.schedule_enabled && <button type="button" disabled={busy} className={button} onClick={() => perform(async () => { await request("pause", { monitorId: monitor.id }); await loadWorkspace(workspace); })}>Pause</button>}
                {monitor.has_saved_token && <button type="button" disabled={busy} className={button} onClick={() => perform(async () => { await request("pause", { monitorId: monitor.id, removeToken: true }); await loadWorkspace(workspace); })}>Remove token</button>}
              </div>
            </div>)}
          </section>}
        </>}
        <p role="status" className="text-xs text-[var(--yellow)]">{busy ? "Working…" : status}</p>
      </div>
    </dialog>
  );
}
