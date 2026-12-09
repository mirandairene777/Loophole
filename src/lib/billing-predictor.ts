export const billingMetrics = {
  egress: { label: "Database Egress", unit: "GB", cumulative: true, free: 5, pro: 250, rate: 0.09 },
  cachedEgress: { label: "Cached Egress", unit: "GB", cumulative: true, free: 5, pro: 250, rate: 0.03 },
  databaseSize: { label: "Database Size", unit: "GB", cumulative: false, free: 0.5, pro: 8, rate: 0.125 },
  storageSize: { label: "File Storage", unit: "GB", cumulative: false, free: 1, pro: 100, rate: 0.021 },
  authMaus: { label: "Auth MAUs", unit: "MAU", cumulative: true, free: 50_000, pro: 100_000, rate: 0.00325 },
} as const;

export type BillingMetric = keyof typeof billingMetrics;
export const metricKeys = Object.keys(billingMetrics) as BillingMetric[];
export type PlanTier = "free" | "pro";
export type Risk = "SAFE" | "WATCH" | "CRITICAL_BREACH";
export interface MetricUsage {
  current: number;
  delta7d?: number;
  delta24h?: number;
  averageToDate?: number;
}
export interface UsageSnapshot {
  planTier: PlanTier;
  cycleStart: string;
  cycleEnd: string;
  asOf: string;
  metrics: Partial<Record<BillingMetric, MetricUsage>>;
  overrides?: Partial<Record<BillingMetric, { quota?: number; overageRate?: number }>>;
}
export interface ResourceForecast {
  key: BillingMetric;
  quota: number;
  current: number;
  linearProjection: number;
  projected: number;
  billableUsage: number;
  dailyRate: number;
  rateSource: "24h" | "7d" | "cycle" | "flat";
  daysToLimit: number | null;
  risk: Risk;
  overageCost: number;
}
export interface BillingForecast {
  planTier: PlanTier;
  basePrice: number;
  elapsedDays: number;
  remainingDays: number;
  totalDays: number;
  resources: ResourceForecast[];
  missingMetrics: BillingMetric[];
  totalOverage: number;
  earliestBreach: ResourceForecast | null;
  primaryCostDriver: ResourceForecast | null;
}

const day = 86_400_000;
const isoDate = /^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d))?$/;

export function isBillingRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isPlanTier(value: unknown): value is PlanTier {
  return value === "free" || value === "pro";
}

function dateValue(value: unknown) {
  if (typeof value !== "string" || !isoDate.test(value)) return NaN;
  const date = new Date(value.slice(0, 10));
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value.slice(0, 10)) return NaN;
  return Date.parse(value);
}

function readAmount(value: unknown, label: string, minimum = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > Number.MAX_SAFE_INTEGER) {
    throw new Error(`${label} must be a valid number.`);
  }
  return value;
}

export function readUsageSnapshot(value: unknown): UsageSnapshot {
  if (!isBillingRecord(value) || !isPlanTier(value.planTier) || !isBillingRecord(value.metrics)) {
    throw new Error("Provide a planTier and a metrics object.");
  }
  const { planTier, cycleStart, cycleEnd, asOf } = value;
  if (typeof cycleStart !== "string" || typeof cycleEnd !== "string" || typeof asOf !== "string") {
    throw new Error("Provide cycleStart, cycleEnd, and asOf as ISO dates.");
  }
  const [start, end, now] = [cycleStart, cycleEnd, asOf].map(dateValue);
  if (![start, end, now].every(Number.isFinite) || start >= end || now < start || now > end) {
    throw new Error("Use valid ISO dates with asOf inside the billing cycle.");
  }

  const metrics: UsageSnapshot["metrics"] = {};
  const overrides: NonNullable<UsageSnapshot["overrides"]> = {};
  for (const key of Object.keys(value.metrics)) {
    if (!metricKeys.includes(key as BillingMetric)) throw new Error("The snapshot contains an unknown metric.");
  }
  for (const key of metricKeys) {
    const metric = value.metrics[key];
    const label = billingMetrics[key].label;
    if (metric !== undefined) {
      if (!isBillingRecord(metric)) throw new Error(`Provide current usage for ${label}.`);
      const current = readAmount(metric.current, label);
      if (key === "authMaus" && !Number.isInteger(current)) throw new Error("Auth MAUs must be a whole number.");
      metrics[key] = { current };
      if (!billingMetrics[key].cumulative && metric.averageToDate !== undefined) {
        metrics[key].averageToDate = readAmount(metric.averageToDate, `${label} cycle average`);
      }
      for (const delta of ["delta7d", "delta24h"] as const) {
        if (metric[delta] !== undefined) {
          metrics[key][delta] = readAmount(metric[delta], `${label} ${delta}`, billingMetrics[key].cumulative ? 0 : -Number.MAX_SAFE_INTEGER);
        }
      }
    }
    if (isBillingRecord(value.overrides) && value.overrides[key] !== undefined) {
      const config = value.overrides[key];
      if (!isBillingRecord(config)) throw new Error(`Invalid quota override for ${label}.`);
      overrides[key] = {};
      if (config.quota !== undefined) {
        const quota = readAmount(config.quota, `${label} quota`);
        if (!quota) throw new Error(`${label} quota must be greater than zero.`);
        overrides[key].quota = quota;
      }
      if (config.overageRate !== undefined) overrides[key].overageRate = readAmount(config.overageRate, `${label} overage rate`);
    }
  }
  if (!Object.keys(metrics).length) throw new Error("Provide current usage for at least one metric.");
  return { planTier, cycleStart, cycleEnd, asOf, metrics, overrides };
}

export function calculateBurnTrajectory(input: UsageSnapshot): BillingForecast {
  const { cycleStart, cycleEnd, asOf, planTier, metrics, overrides } = readUsageSnapshot(input);
  const elapsedDays = (Date.parse(asOf) - Date.parse(cycleStart)) / day;
  const remainingDays = (Date.parse(cycleEnd) - Date.parse(asOf)) / day;
  const totalDays = elapsedDays + remainingDays;
  const resources = metricKeys.flatMap((key): ResourceForecast[] => {
    const usage = metrics[key];
    if (!usage) return [];
    const metric = billingMetrics[key];
    const quota = overrides?.[key]?.quota ?? metric[planTier];
    const cycleRate = metric.cumulative && elapsedDays > 0 ? usage.current / elapsedDays : 0;
    const weekRate = usage.delta7d === undefined ? undefined : usage.delta7d / 7;
    const dayRate = usage.delta24h;
    const useDay = dayRate !== undefined && (weekRate === undefined || dayRate >= weekRate);
    const dailyRate = useDay ? dayRate : weekRate ?? cycleRate;
    const rateSource = useDay ? "24h" : weekRate !== undefined ? "7d" : metric.cumulative && elapsedDays > 0 ? "cycle" : "flat";
    const linearProjection = usage.current + cycleRate * remainingDays;
    const projected = Math.max(0, usage.current + dailyRate * remainingDays);
    const sizeDays = dailyRate < 0 ? Math.min(remainingDays, usage.current / -dailyRate) : remainingDays;
    const billableUsage = metric.cumulative ? projected : (
      (usage.averageToDate ?? usage.current) * elapsedDays + (usage.current + projected) * sizeDays / 2
    ) / totalDays;
    const daysToLimit = usage.current > quota ? 0 : dailyRate > 0 && projected > quota ? (quota - usage.current) / dailyRate : null;
    const risk: Risk = daysToLimit !== null ? "CRITICAL_BREACH" : Math.max(projected, usage.current) >= quota * 0.75 ? "WATCH" : "SAFE";
    const rate = planTier === "free" ? 0 : overrides?.[key]?.overageRate ?? metric.rate;
    return [{ key, quota, current: usage.current, linearProjection, projected, billableUsage, dailyRate, rateSource, daysToLimit, risk,
      overageCost: Math.max(0, billableUsage - quota) * rate }];
  });
  const earliestBreach = resources.filter(({ daysToLimit }) => daysToLimit !== null)
    .sort((a, b) => a.daysToLimit! - b.daysToLimit!)[0] ?? null;
  const primaryCostDriver = [...resources].sort((a, b) => b.overageCost - a.overageCost
    || b.projected / b.quota - a.projected / a.quota)[0] ?? null;
  return {
    planTier, basePrice: planTier === "pro" ? 25 : 0, elapsedDays, remainingDays, totalDays,
    resources, missingMetrics: metricKeys.filter((key) => !metrics[key]),
    totalOverage: resources.reduce((total, resource) => total + resource.overageCost, 0),
    earliestBreach, primaryCostDriver,
  };
}

export function spikeDemo(planTier: PlanTier = "pro"): UsageSnapshot {
  return {
    planTier, cycleStart: "2026-12-01", asOf: "2026-12-12", cycleEnd: "2027-01-01",
    metrics: {
      egress: { current: 198, delta7d: 76.3, delta24h: 18.4 },
      cachedEgress: { current: 120, delta7d: 29.4, delta24h: 5.2 },
      databaseSize: { current: 5.6, delta7d: 0.35 },
      storageSize: { current: 63, delta7d: 7 },
      authMaus: { current: 32_400, delta7d: 8750, delta24h: 1400 },
    },
  };
}

export const exampleBillingCsv = `metric,current,delta7d,delta24h,cycleStart,cycleEnd,asOf
egress,198,76.3,18.4,2026-12-01,2027-01-01,2026-12-12
cachedEgress,120,29.4,5.2,,,
databaseSize,5.6,0.35,,,,
storageSize,63,7,,,,
authMaus,32400,8750,1400,,,`;

export function parseManualBilling(text: string, planTier: PlanTier): UsageSnapshot {
  const input = text.replace(/^\uFEFF/, "").trim();
  if (input.startsWith("{")) {
    let parsed: unknown;
    try { parsed = JSON.parse(input); } catch { throw new Error("The JSON snapshot is invalid."); }
    if (!isBillingRecord(parsed)) throw new Error("Enter a JSON snapshot object.");
    return readUsageSnapshot({ ...parsed, planTier });
  }

  const cells = (line: string) => line.split(",").map((cell) => cell.trim().replace(/^"([^"]*)"$/, "$1"));
  const [header = "", ...rows] = input.split(/\r?\n/).filter((line) => line.trim());
  if (cells(header).join(",") !== "metric,current,delta7d,delta24h,cycleStart,cycleEnd,asOf") {
    throw new Error("Use the CSV template header or paste a JSON snapshot.");
  }
  const metrics: UsageSnapshot["metrics"] = {};
  const dates = { cycleStart: "", cycleEnd: "", asOf: "" };
  for (const row of rows) {
    const fields = cells(row);
    if (fields.length !== 7) throw new Error("Each CSV row must have seven columns, including empty fields.");
    const [key, current, delta7d, delta24h, cycleStart, cycleEnd, asOf] = fields;
    if (!metricKeys.includes(key as BillingMetric) || metrics[key as BillingMetric] || !current) {
      throw new Error("Provide one row with current usage for each included metric.");
    }
    metrics[key as BillingMetric] = { current: Number(current), delta7d: delta7d ? Number(delta7d) : undefined,
      delta24h: delta24h ? Number(delta24h) : undefined };
    for (const [field, date] of Object.entries({ cycleStart, cycleEnd, asOf }) as [keyof typeof dates, string][]) {
      if (date && dates[field] && dates[field] !== date) throw new Error("All CSV rows must use the same cycle dates.");
      if (date) dates[field] = date;
    }
  }
  return readUsageSnapshot({ planTier, metrics, ...dates });
}

export function billingAlertResource(forecast: BillingForecast, threshold: number) {
  return forecast.resources.filter((resource) => Math.max(resource.current, resource.projected) >= resource.quota * threshold / 100)
    .sort((a, b) => (a.daysToLimit ?? Infinity) - (b.daysToLimit ?? Infinity)
      || b.overageCost - a.overageCost || b.projected / b.quota - a.projected / a.quota)[0] ?? null;
}
