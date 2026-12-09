"use client";

import { useState, type FormEvent } from "react";
import type { WorkspaceIntent } from "./WorkspaceDialog";
import {
  billingAlertResource, billingMetrics, calculateBurnTrajectory, exampleBillingCsv, metricKeys,
  parseManualBilling, spikeDemo, type BillingForecast, type PlanTier, type ResourceForecast, type UsageSnapshot,
} from "../lib/billing-predictor";

const panel = "panel";
const heading = "border-b border-[var(--border)] px-4 py-3 text-xs font-semibold tracking-wide text-[var(--text)]";
const button = "button";
const field = "w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)] focus-visible:outline-[var(--blue)]";
const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const riskColors = { SAFE: "text-[var(--green)]", WATCH: "text-[var(--yellow)]", CRITICAL_BREACH: "text-[var(--red)]" };
const errorText = (error: unknown) => error instanceof Error ? error.message : "The request could not finish.";
type Source = "demo" | "manual" | "supabase";

interface ConnectedUsage {
  snapshot: UsageSnapshot;
  projectName: string;
  activityBuckets: number | null;
}
interface AlertResult {
  sent: boolean;
}

async function postBilling<T>(endpoint: "analyze" | "alert", payload: object): Promise<T> {
  const response = await fetch(`/api/billing/${endpoint}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(typeof value.error === "string" ? value.error : "The request failed.");
  return value as T;
}

function velocity(resource: ResourceForecast) {
  return `${resource.dailyRate > 0 ? "+" : ""}${amount.format(resource.dailyRate)} ${billingMetrics[resource.key].unit}/day`;
}

function eta(resource: ResourceForecast) {
  if (resource.daysToLimit === null) return "—";
  return resource.daysToLimit === 0 ? "NOW" : `${resource.daysToLimit.toFixed(1)} days`;
}

function BurnProgress({ resource }: { resource: ResourceForecast }) {
  const max = Math.max(resource.current, resource.projected, resource.quota * 1.2);
  const current = resource.current / max * 100;
  const projection = resource.projected / max * 100;
  const marker = resource.quota / max * 100;
  const projectedColor = resource.risk === "CRITICAL_BREACH" ? "var(--red)" : "var(--yellow)";
  return (
    <div className="min-w-44">
      <div role="img" aria-label={`Current ${amount.format(resource.current)}, forecast ${amount.format(resource.projected)}, quota ${amount.format(resource.quota)}`}
        className="relative h-2.5 bg-[var(--raised)]">
        <span className="absolute inset-y-0 left-0 bg-[var(--green)]" style={{ width: `${current}%` }} />
        {projection > current && <span className="absolute inset-y-0" style={{ left: `${current}%`, width: `${projection - current}%`,
          background: `repeating-linear-gradient(135deg, ${projectedColor} 0 2px, transparent 2px 5px)` }} />}
        <span className="absolute -inset-y-0.5 w-px bg-[var(--text)]" style={{ left: `${marker}%` }} />
      </div>
      <div className="mt-1 flex justify-between gap-2 text-[10px] text-[var(--muted)]">
        <span>{amount.format(resource.projected)} {billingMetrics[resource.key].unit} projected</span>
        <span>100% quota</span>
      </div>
    </div>
  );
}

function ForecastMatrix({ forecast, planTier }: { forecast: BillingForecast | null; planTier: PlanTier }) {
  return (
    <section className={panel} aria-labelledby="billing-matrix-title">
      <h3 id="billing-matrix-title" className={heading}>RESOURCE BURN-RATE MATRIX</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[49rem] text-left text-xs">
          <thead className="bg-[var(--bg)] text-[10px] tracking-wide text-[var(--text)]">
            <tr>{["RESOURCE", "CURRENT / INCLUDED", "CYCLE PROJECTION", "DAILY VELOCITY", "BREACH ETA", "EST. OVERAGE"].map((label) => (
              <th scope="col" key={label} className="px-4 py-3">{label}</th>
            ))}</tr>
          </thead>
          <tbody>
            {metricKeys.map((key) => {
              const metric = billingMetrics[key];
              const resource = forecast?.resources.find((item) => item.key === key);
              return (
                <tr className="border-t border-[var(--border)]" key={key}>
                  <th scope="row" className="px-4 py-4 font-medium">
                    {metric.label}
                    {key === "databaseSize" && planTier === "pro" && <span className="mt-1 block text-[10px] text-[var(--muted)]">Provisioned disk for Pro</span>}
                  </th>
                  <td className="px-4 py-4 whitespace-nowrap">{resource ? amount.format(resource.current) : "—"} / {amount.format(resource?.quota ?? metric[planTier])} {metric.unit}</td>
                  {resource ? <>
                    <td className="px-4 py-4"><BurnProgress resource={resource} /></td>
                    <td className="px-4 py-4 whitespace-nowrap">{velocity(resource)}<span className="mt-1 block text-[10px] text-[var(--muted)]">{resource.rateSource === "flat" ? "Flat · no history" : resource.rateSource}</span></td>
                    <td className={`px-4 py-4 whitespace-nowrap ${riskColors[resource.risk]}`}>{eta(resource)}<span className="mt-1 block text-[10px]">{resource.risk === "CRITICAL_BREACH" ? "CRITICAL" : resource.risk}</span></td>
                    <td className={`px-4 py-4 ${resource.overageCost > 0 ? "text-[var(--red)]" : "text-[var(--text)]"}`}>{currency.format(resource.overageCost)}</td>
                  </> : <td colSpan={4} className="px-4 py-4 text-[var(--muted)]">Usage unavailable · supply this metric in manual mode</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-[var(--border)] px-4 py-3 text-[11px] leading-5 text-[var(--muted)]">
        Solid shows current usage. Hatching shows added usage at cycle close. Size charges use an estimated cycle average. Most Supabase quotas are shared across the organization.
      </p>
    </section>
  );
}

export default function BillingPredictor({ onWorkspace }: { onWorkspace: (intent: WorkspaceIntent) => void }) {
  const [plan, setPlan] = useState<PlanTier>("pro");
  const [snapshot, setSnapshot] = useState<UsageSnapshot>(() => spikeDemo());
  const [source, setSource] = useState<Source>("demo");
  const [drawer, setDrawer] = useState<"connect" | "manual" | null>(null);
  const [projectRef, setProjectRef] = useState("");
  const [projectName, setProjectName] = useState("");
  const [activityBuckets, setActivityBuckets] = useState<number | null>(null);
  const [manual, setManual] = useState("");
  const [inputStatus, setInputStatus] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [threshold, setThreshold] = useState(80);
  const [alertProject, setAlertProject] = useState("spike-demo");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [alertStatus, setAlertStatus] = useState("");
  const [alertBusy, setAlertBusy] = useState(false);
  const activeSnapshot = { ...snapshot, planTier: plan, metrics: { ...snapshot.metrics } };
  const needsRescan = source === "supabase" && snapshot.planTier !== plan;
  if (needsRescan) delete activeSnapshot.metrics.databaseSize;
  const forecast = Object.keys(activeSnapshot.metrics).length ? calculateBurnTrajectory(activeSnapshot) : null;
  const driver = forecast?.primaryCostDriver;
  const breach = forecast?.earliestBreach;
  const thresholdResource = forecast && billingAlertResource(forecast, threshold);

  function loadDemo() {
    setSnapshot(spikeDemo(plan));
    setSource("demo");
    setAlertProject("spike-demo");
    setAlertStatus("");
    setInputStatus("");
    setDrawer(null);
  }

  function useManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const next = parseManualBilling(manual, plan);
      setSnapshot(next);
      if (source === "demo") setAlertProject("manual-snapshot");
      setSource("manual");
      setInputStatus("");
      setDrawer(null);
    } catch (error) {
      setInputStatus(errorText(error));
    }
  }

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const token = String(new FormData(form).get("token") ?? "").trim();
    form.reset();
    const ref = projectRef.trim();
    setConnecting(true);
    setInputStatus("");
    try {
      const result = await postBilling<ConnectedUsage>("analyze", { projectRef: ref, accessToken: token, planTier: plan });
      setSnapshot(result.snapshot);
      setProjectName(result.projectName);
      setActivityBuckets(result.activityBuckets);
      setAlertProject(ref);
      setSource("supabase");
      setDrawer(null);
    } catch (error) {
      setInputStatus(errorText(error));
    } finally {
      setConnecting(false);
    }
  }

  async function runAlert() {
    setAlertBusy(true);
    setAlertStatus("");
    try {
      const result = await postBilling<AlertResult>("alert", { mode: "test", projectRef: alertProject.trim(),
        planTier: plan, threshold, webhookUrl: webhookUrl.trim(), snapshot: forecast ? activeSnapshot : undefined });
      setAlertStatus(result.sent ? "Test alert sent." : "The test alert could not be delivered.");
    } catch (error) {
      setAlertStatus(errorText(error));
    } finally {
      setAlertBusy(false);
    }
  }

  return (
    <section aria-labelledby="billing-title" className="billing-workbench">
      <header className="panel tool-header flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 id="billing-title" className="text-xl font-semibold sm:text-2xl">Usage &amp; Cost Guard</h1>
          <p className="mt-1 text-xs text-[var(--muted)]">{source === "demo" ? "Simulated egress spike" : source === "supabase" ? projectName : "Manual usage snapshot"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Billing plan" value={plan} disabled={connecting} onChange={(event) => setPlan(event.target.value as PlanTier)} className={button}>
            <option value="free">FREE TIER</option><option value="pro">PRO PLAN · $25/MO</option>
          </select>
          <button type="button" disabled={connecting} className={button} onClick={loadDemo}>Load spike demo</button>
          <button type="button" disabled={connecting} className={button} aria-expanded={drawer === "manual"} onClick={() => { setInputStatus(""); setDrawer(drawer === "manual" ? null : "manual"); }}>Import CSV or JSON</button>
          <button type="button" disabled={connecting} className="button primary" aria-expanded={drawer === "connect"} onClick={() => { setInputStatus(""); setDrawer(drawer === "connect" ? null : "connect"); }}>Connect Supabase</button>
          <button type="button" disabled={!forecast} className={button} onClick={() => onWorkspace({ kind: "billing", snapshot: activeSnapshot, projectName: source === "supabase" ? projectName : undefined })}>Save to workspace history</button>
          <button type="button" className={button} onClick={() => onWorkspace({ kind: "history" })}>Workspace history</button>
        </div>
      </header>

      <div className="grid gap-4 pt-4">
        {drawer === "connect" && (
          <form className={panel} onSubmit={connect}>
            <h3 className={heading}>CONNECT SUPABASE</h3>
            <div className="grid gap-3 p-4">
              <p className="text-xs leading-5 text-[var(--text)]">Zero-storage mode: token is used in-memory for this scan only.</p>
              <p className="text-[11px] leading-5 text-[var(--muted)]">PAT permissions: <code>project_admin_read</code>, <code>analytics_usage_read</code>, <code>database_read</code>, and <code>infra_disk_config_read</code> for Pro disk size.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs">Project Ref<input className={field} value={projectRef} onChange={(event) => setProjectRef(event.target.value)} pattern="[a-z0-9]{20}" maxLength={20} required /></label>
                <label className="grid gap-1 text-xs">Read-Only PAT<input className={field} name="token" type="password" autoComplete="off" minLength={16} maxLength={2048} required /></label>
              </div>
              <button type="submit" disabled={connecting} className={`${button} justify-self-start`}>{connecting ? "Scanning…" : "Run read-only scan"}</button>
              {inputStatus && <p role="alert" className="text-xs text-[var(--yellow)]">{inputStatus}</p>}
            </div>
          </form>
        )}
        {drawer === "manual" && (
          <form className={panel} onSubmit={useManual}>
            <div className={`${heading} flex flex-wrap items-center justify-between gap-2`}>
              <h3><label htmlFor="billing-manual">USAGE SNAPSHOT</label></h3>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={button} onClick={() => setManual(exampleBillingCsv)}>CSV template</button>
                <button type="button" className={button} onClick={() => setManual(JSON.stringify(activeSnapshot, null, 2))}>Current snapshot as JSON</button>
              </div>
            </div>
            <div className="grid gap-3 p-4">
              <textarea id="billing-manual" className={`${field} min-h-44`} spellCheck={false} value={manual} onChange={(event) => setManual(event.target.value)} maxLength={24_000} required placeholder="Paste CSV from the template or a JSON usage snapshot…" />
              <button type="submit" className="button primary justify-self-start">Analyze snapshot</button>
              {inputStatus && <p role="alert" className="text-xs text-[var(--yellow)]">{inputStatus}</p>}
            </div>
          </form>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className={`${panel} p-4`}>
            <p className="text-xs tracking-wide text-[var(--muted)]">PROJECTED CYCLE OVERAGE</p>
            <p className={`mt-2 text-2xl font-semibold ${forecast?.totalOverage ? "text-[var(--red)]" : forecast ? "text-[var(--green)]" : "text-[var(--muted)]"}`}>
              {forecast ? `${forecast.totalOverage ? "+" : ""}${currency.format(forecast.totalOverage)}` : "—"}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted)]">{plan === "free" ? "Free-tier limits apply" : "Usage only · excludes base plan"}{forecast?.missingMetrics.length ? " · partial data" : ""}</p>
          </div>
          <div className={`${panel} p-4`}>
            <p className="text-xs tracking-wide text-[var(--muted)]">EARLIEST BREACH COUNTDOWN</p>
            <p className={`mt-2 text-lg font-semibold ${breach ? "text-[var(--red)]" : forecast ? "text-[var(--green)]" : "text-[var(--muted)]"}`}>
              {breach ? (breach.daysToLimit === 0 ? "QUOTA REACHED" : `BREACH IN ${eta(breach).toUpperCase()}`)
                : !forecast ? "NO USAGE DATA" : forecast.missingMetrics.length ? "NO BREACH IN KNOWN METRICS" : "No breach projected"}
            </p>
            {breach && <p className="mt-1 text-[11px] text-[var(--muted)]">{billingMetrics[breach.key].label}</p>}
          </div>
          <div className={`${panel} p-4`}>
            <p className="text-xs tracking-wide text-[var(--muted)]">PRIMARY COST DRIVER</p>
            <p className="mt-2 text-lg font-semibold text-[var(--text)]">{driver ? billingMetrics[driver.key].label.toUpperCase() : "—"}</p>
            {driver && <p className="mt-1 text-[11px] text-[var(--muted)]">{velocity(driver)}{driver.overageCost === 0 ? " · highest projected quota use" : ""}</p>}
          </div>
        </div>

        <p className="text-xs leading-5 text-[var(--muted)]">
          Cycle {snapshot.cycleStart.slice(0, 10)} → {snapshot.cycleEnd.slice(0, 10)} · as of {snapshot.asOf.slice(0, 10)}
          {source === "supabase" && ` · UTC calendar-month estimate${activityBuckets === null ? "" : ` · ${activityBuckets} API activity intervals retrieved`}. Add billing totals and actual cycle dates in manual mode.`}
          {needsRescan && " Reconnect to retrieve the size measurement for this plan."}
        </p>
        <ForecastMatrix forecast={forecast} planTier={plan} />

        <section className={panel} aria-labelledby="billing-alert-title">
          <h3 id="billing-alert-title" className={heading}>OVERAGE ALERT &amp; WEBHOOK</h3>
          <div className="grid gap-4 p-4">
            <div className="grid gap-3 md:grid-cols-[1fr_2fr_1fr]">
              <label className="grid gap-1 text-xs">Alert project reference<input className={field} value={alertProject} onChange={(event) => setAlertProject(event.target.value)} maxLength={64} /></label>
              <label className="grid gap-1 text-xs">Slack / Discord Webhook URL<input className={field} type="password" autoComplete="off" placeholder="https://…" value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} maxLength={2048} /></label>
              <label className="grid gap-1 text-xs">Quota threshold · {threshold}%<input aria-label="Quota threshold" type="range" min={50} max={95} value={threshold} onChange={(event) => setThreshold(Number(event.target.value))} className="accent-[var(--accent)]" /></label>
            </div>
            {thresholdResource && <p role="status" className="text-xs text-[var(--yellow)]">{billingMetrics[thresholdResource.key].label} meets the {threshold}% alert threshold.</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={alertBusy || !webhookUrl.trim() || !alertProject.trim()} className={button} onClick={runAlert}>Send test alert</button>
              <button type="button" className="button primary" onClick={() => onWorkspace({ kind: "schedule",
                projectRef: /^[a-z0-9]{20}$/.test(alertProject.trim()) ? alertProject.trim() : "",
                projectName: source === "supabase" ? projectName : "", planTier: plan, threshold, webhookUrl,
                baseline: source === "manual" ? activeSnapshot : undefined })}>Enable scheduled alerts</button>
            </div>
            {alertStatus && <p role="status" className="text-xs text-[var(--text)]">{alertStatus}</p>}
          </div>
        </section>
      </div>
    </section>
  );
}
