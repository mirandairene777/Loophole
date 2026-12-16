"use client";
import ShareReport from "@/components/ShareReport";

import { Activity, CalendarDays, CircleDollarSign, Database, FolderOpen, Gauge, History, Presentation, Save, Users, Webhook, Zap } from "lucide-react";
import { useState, type FormEvent } from "react";
import { billingMetrics, calculateBurnTrajectory, type UsageSnapshot } from "../lib/billing-predictor";
import type { WorkspaceIntent } from "./WorkspaceDialog";
import styles from "./LimitSpeedometer.module.css";

const resources = [
  { key: "egress", name: "Bandwidth / Egress", unit: "GB", scale: 1, step: 0.01, icon: Activity, help: "Data sent from Supabase to your app or its visitors." },
  { key: "databaseSize", name: "Database Storage", unit: "MB", scale: 1000, step: 1, icon: Database, help: "Space used by your database tables and indexes." },
  { key: "storageSize", name: "File Storage", unit: "GB", scale: 1, step: 0.001, icon: FolderOpen, help: "Space used by files such as images, videos, and uploads." },
  { key: "authMaus", name: "Auth Users", unit: "users", scale: 1, step: 1, icon: Users, help: "Unique users who sign in or refresh their session during the month." },
] as const;

const scenarios = [
  { id: "normal", name: "Normal Dev Testing", detail: "A few people testing throughout the month.", day: 10, fraction: 0.14, icon: Gauge, tone: "safe" },
  { id: "capstone", name: "Capstone Presentation Day", detail: "500 testers arrive on top of your usual activity.", day: 12, fraction: 0.32, icon: Presentation, tone: "caution" },
  { id: "loop", name: "Buggy useEffect Loop", detail: "Runaway fetches push usage up fast.", day: 10, fraction: 0.48, icon: Zap, tone: "redline" },
] as const;

const zones = [
  { tone: "safe", color: "#2EA043", start: 0, end: 70, label: "Safe headroom" },
  { tone: "caution", color: "#D29922", start: 70, end: 100, label: "Approaching limit" },
  { tone: "redline", color: "#F85149", start: 100, end: 150, label: "Redline: will hit cap" },
] as const;

const monthDays = 30;
const dayMs = 86_400_000;
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const ticks = Array.from({ length: 31 }, (_, index) => index * 5);
const labels = [0, 70, 100, 150];
const centerX = 220;
const centerY = 178;

function angleAt(percent: number) {
  return -120 + Math.min(percent, 150) * 1.6;
}

function pointAt(percent: number, radius: number) {
  const angle = angleAt(percent) * Math.PI / 180;
  return { x: centerX + Math.sin(angle) * radius, y: centerY - Math.cos(angle) * radius };
}

function arcBetween(start: number, end: number, radius: number) {
  const from = pointAt(start, radius);
  const to = pointAt(end, radius);
  return `M ${from.x},${from.y} A ${radius},${radius} 0 0 1 ${to.x},${to.y}`;
}

function zoneFor(percent: number) {
  return percent >= 100 ? zones[2] : percent >= 70 ? zones[1] : zones[0];
}

function scenarioUsage(resource: (typeof resources)[number], fraction: number) {
  const { free } = billingMetrics[resource.key];
  return Number((free * resource.scale * fraction).toFixed(3));
}

function Dial({ percent }: { percent: number }) {
  return (
    <svg className={styles.dial} viewBox="0 0 440 265" aria-hidden="true">
      {zones.map(({ tone, color, start, end }) => (
        <g key={tone}>
          <path d={arcBetween(start, end, 146)} stroke={color} strokeWidth="14" opacity=".18" fill="none" />
          <path d={arcBetween(start, end, 146)} stroke={color} strokeWidth="2" opacity=".8" fill="none" />
        </g>
      ))}
      {ticks.map((tick) => {
        const major = labels.includes(tick);
        const start = pointAt(tick, major ? 127 : 132);
        const end = pointAt(tick, 139);
        return <line key={tick} x1={start.x} y1={start.y} x2={end.x} y2={end.y}
          stroke={zoneFor(tick).color} strokeWidth={major ? 2 : 1} opacity={major ? 1 : 0.55} />;
      })}
      {labels.map((label) => {
        const position = pointAt(label, 111);
        return <text key={label} x={position.x} y={position.y} className={styles.tickLabel} textAnchor="middle" dominantBaseline="middle">
          {label === 150 ? "150+" : label}
        </text>;
      })}
      <g className="transition-transform duration-500 ease-out motion-reduce:transition-none"
        style={{ transform: `rotate(${angleAt(percent)}deg)`, transformOrigin: `${centerX}px ${centerY}px` }}>
        <path d="M 216 184 L 219 61 L 221 61 L 224 184 Z" fill="#E6EDF3" />
        <path d="M 219 65 L 219 115" stroke={zoneFor(percent).color} strokeWidth="2" />
      </g>
      <circle cx={centerX} cy={centerY} r="9" fill="#0d1117" stroke="#8B949E" strokeWidth="2" />
      <circle cx={centerX} cy={centerY} r="3" fill="#E6EDF3" />
    </svg>
  );
}

export default function LimitSpeedometer({ onWorkspace }: { onWorkspace: (intent: WorkspaceIntent) => void }) {
  const [resource, setResource] = useState<(typeof resources)[number]>(resources[0]);
  const [used, setUsed] = useState(() => scenarioUsage(resources[0], scenarios[0].fraction));
  const [currentDay, setCurrentDay] = useState<number>(scenarios[0].day);
  const [scenario, setScenario] = useState<(typeof scenarios)[number]["id"] | null>("normal");
  const [alertStatus, setAlertStatus] = useState("");
  const [sending, setSending] = useState(false);
  const metric = billingMetrics[resource.key];
  const quota = metric.free * resource.scale;
  const current = used / resource.scale;
  const now = Date.now();
  const snapshot: UsageSnapshot = {
    planTier: "pro",
    cycleStart: new Date(now - currentDay * dayMs).toISOString(),
    cycleEnd: new Date(now + (monthDays - currentDay) * dayMs).toISOString(),
    asOf: new Date(now).toISOString(),
    metrics: { [resource.key]: { current, delta24h: current / currentDay, averageToDate: current / 2 } },
  };
  const { projected, dailyRate, overageCost } = calculateBurnTrajectory(snapshot).resources[0];
  const percent = Number((projected / metric.free * 100).toFixed(8));
  const zone = zoneFor(percent);
  const shownPercent = Math.floor(percent + 1e-9);
  const daysUntilLimit = used >= quota ? "At limit"
    : percent >= 100 && dailyRate > 0 ? `${number.format(Math.round((metric.free - current) / dailyRate * 10) / 10)} days left`
      : "Won’t hit limit";
  const unitLabel = (value: number) => `${number.format(value)} ${resource.unit}`;
  const quotaLabel = resource.key === "authMaus" ? "50k users" : unitLabel(quota);
  const fill = (value: number, max: number) => `${value / max * 100}%`;

  function selectResource(next: (typeof resources)[number]) {
    const nextQuota = billingMetrics[next.key].free * next.scale;
    const nextUsed = Math.round((used / quota * nextQuota) / next.step) * next.step;
    setUsed(Number(nextUsed.toFixed(3)));
    setResource(next);
  }

  async function sendTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setSending(true);
    setAlertStatus("");
    try {
      const response = await fetch("/api/billing/alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "test", projectRef: "free-tier-speedometer", webhookUrl: fields.get("webhook"),
          snapshot: { ...snapshot, planTier: "free" },
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "The test alert could not be sent.");
      setAlertStatus("Test alert sent.");
    } catch (error) {
      setAlertStatus(error instanceof Error ? error.message : "The test alert could not be sent.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className={styles.speedometer} aria-labelledby="speedometer-title">
      <header className={styles.header}>
        <div>
          <h1 id="speedometer-title">Free-Tier Speedometer</h1>
          <ShareReport title="Free-tier forecast" summary={resource.key + " is projected to reach " + shownPercent + "% of the free allowance by month end. What would you optimize first?"} />
          <p>See whether your Supabase project will stay within its free limit.</p>
        </div>
        <button type="button" className="button" onClick={() => onWorkspace({ kind: "history" })}>
          <History size={15} aria-hidden="true" /> Workspace history
        </button>
      </header>

      <fieldset className={styles.resources}>
        <legend className="sr-only">Resource to check</legend>
        {resources.map((item) => {
          const Icon = item.icon;
          const amount = billingMetrics[item.key].free * item.scale;
          return <label key={item.key} className={styles.resource}>
            <input type="radio" className="sr-only" name="speedometer-resource" checked={item.key === resource.key}
              onChange={() => selectResource(item)} />
            <Icon size={19} aria-hidden="true" />
            <span><strong>{item.name}</strong><small>{item.key === "authMaus" ? "50k users" : `${number.format(amount)} ${item.unit}`} free</small></span>
          </label>;
        })}
      </fieldset>

      <div className={styles.cluster}>
        <section className={styles.instrument} aria-labelledby="projection-heading">
          <h2 id="projection-heading">Projected month-end usage</h2>
          <div className={styles.dialWrap}>
            <Dial percent={percent} />
            <div className={styles.digital}>
              <strong>{number.format(shownPercent)}<span>%</span></strong>
              <span>of {quotaLabel} free</span>
            </div>
          </div>
          <div className={styles.condition} data-tone={zone.tone}><i aria-hidden="true" />{zone.label}</div>
          <p role="status" className="sr-only">{shownPercent}% of the free limit. {zone.label}.</p>
          <p className={styles.projection}>{unitLabel(projected)} projected at your current pace</p>
          <dl className={styles.readouts}>
            <div><dt><Activity size={14} aria-hidden="true" /> Daily burn speed</dt><dd>{unitLabel(dailyRate * resource.scale)} / day</dd></div>
            <div><dt><CalendarDays size={14} aria-hidden="true" /> Days until limit</dt><dd>{daysUntilLimit}</dd></div>
            <div><dt><CircleDollarSign size={14} aria-hidden="true" /> Pro overage estimate</dt><dd>{usd.format(overageCost) === "$0.00" ? "$0.00" : `+${usd.format(overageCost)}`}</dd></div>
          </dl>
        </section>

        <section className={styles.controls} aria-labelledby="controls-heading">
          <h2 id="controls-heading">Check your usage</h2>
          <p>{resource.help}</p>
          <div className={styles.sliderGroup}>
            <div className={styles.sliderLabel}><label htmlFor="speedometer-usage">Used so far</label><output htmlFor="speedometer-usage">{unitLabel(used)}</output></div>
            <input id="speedometer-usage" type="range" min={0} max={quota} step={resource.step} value={used}
              aria-valuetext={unitLabel(used)} style={{ backgroundSize: `${fill(used, quota)} 100%` }}
              onChange={(event) => { setUsed(event.currentTarget.valueAsNumber); setScenario(null); }} />
            <div className={styles.rangeEnds}><span>0 {resource.unit}</span><span>{quotaLabel} free</span></div>
          </div>
          <div className={styles.sliderGroup}>
            <div className={styles.sliderLabel}><label htmlFor="speedometer-day">Current day of month</label><output htmlFor="speedometer-day">Day {currentDay}</output></div>
            <input id="speedometer-day" type="range" min={1} max={monthDays} value={currentDay}
              aria-valuetext={`Day ${currentDay}`} style={{ backgroundSize: `${fill(currentDay - 1, monthDays - 1)} 100%` }}
              onChange={(event) => { setCurrentDay(event.currentTarget.valueAsNumber); setScenario(null); }} />
            <div className={styles.rangeEnds}><span>Day 1</span><span>Day 30</span></div>
          </div>
          <div className={styles.scenarios}>
            <h3>Try a scenario</h3>
            {scenarios.map(({ id, name, detail, day, fraction, icon: Icon, tone }) => (
              <button key={id} type="button" data-tone={tone} aria-pressed={scenario === id}
                onClick={() => { setUsed(scenarioUsage(resource, fraction)); setCurrentDay(day); setScenario(id); }}>
                <span className={styles.scenarioIcon}><Icon size={17} aria-hidden="true" /></span>
                <span><strong>{name}</strong><small>{detail}</small></span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className={styles.footnote}>
        <p>The forecast assumes your current daily pace continues for a 30-day month. Pro overage uses the <a href="https://supabase.com/pricing">Supabase Pro allowance</a> and excludes the subscription fee.</p>
        <button type="button" className="button" onClick={() => onWorkspace({ kind: "billing", snapshot, projectName: resource.name })}>
          <Save size={15} aria-hidden="true" /> Save forecast
        </button>
      </div>
      <details className={styles.webhook}>
        <summary><Webhook size={15} aria-hidden="true" /> Send a webhook test</summary>
        <form onSubmit={sendTest}>
          <label htmlFor="speedometer-webhook">Webhook URL</label>
          <input id="speedometer-webhook" name="webhook" type="password" placeholder="https://…" autoComplete="off" required maxLength={2048} />
          <button className="button" type="submit" disabled={sending}>{sending ? "Sending…" : "Send test alert"}</button>
          <p role="status">{alertStatus}</p>
        </form>
      </details>
    </section>
  );
}
