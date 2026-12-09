import { BillingRequestError } from "./billing-http";
import { isBillingRecord, type PlanTier, type UsageSnapshot } from "./billing-predictor";

const apiRoot = "https://api.supabase.com/v1/projects";
const projectReference = /^[a-z0-9]{20}$/;

export function isProjectRef(value: unknown): value is string {
  return typeof value === "string" && projectReference.test(value);
}

async function managementRequest(path: string, token: string, query?: string) {
  try {
    const response = await fetch(`${apiRoot}/${path}`, {
      method: query ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(query && { "Content-Type": "application/json" }) },
      body: query ? JSON.stringify({ query }) : undefined,
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401 || response.status === 403) throw new BillingRequestError(403, "Supabase denied access. Check the project and read permissions.");
    if (response.status === 404) throw new BillingRequestError(404, "Supabase could not find this project or endpoint.");
    if (response.status === 429) throw new BillingRequestError(429, "Supabase is rate limiting requests. Try again shortly.");
    if (!response.ok) throw new Error();
    return await response.json() as unknown;
  } catch (error) {
    if (error instanceof BillingRequestError) throw error;
    throw new BillingRequestError(502, "Supabase did not return usable data.");
  }
}

function amount(value: unknown) {
  const number = typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) && number >= 0 ? number : undefined;
}

async function readBytes(ref: string, token: string, query: string) {
  const output = await managementRequest(`${ref}/database/query/read-only`, token, query);
  const rows = Array.isArray(output) ? output : isBillingRecord(output) ? output.result : undefined;
  return Array.isArray(rows) && isBillingRecord(rows[0]) ? amount(rows[0].bytes) : undefined;
}

export async function loadSupabaseUsage(ref: string, token: string, planTier: PlanTier, now = new Date()) {
  const project = await managementRequest(ref, token);
  if (!isBillingRecord(project) || project.ref !== ref) throw new BillingRequestError(502, "Supabase returned unexpected project information.");
  const optional = <T>(promise: Promise<T>) => promise.catch(() => undefined);
  const [activity, databaseSize, storageBytes] = await Promise.all([
    optional(managementRequest(`${ref}/analytics/endpoints/usage.api-counts`, token)),
    optional(planTier === "pro"
      ? managementRequest(`${ref}/config/disk`, token).then((disk) => isBillingRecord(disk) && isBillingRecord(disk.attributes)
        ? amount(disk.attributes.size_gb) : undefined)
      : readBytes(ref, token, "select pg_catalog.pg_database_size(pg_catalog.current_database()) as bytes").then((bytes) => bytes === undefined ? undefined : bytes / 1e9)),
    optional(readBytes(ref, token, `select case
      when pg_catalog.row_security_active('storage.objects'::pg_catalog.regclass) then null
      else coalesce(sum((metadata->>'size')::numeric), 0)
      end as bytes from storage.objects where metadata->>'size' ~ '^[0-9]+$'`)),
  ]);
  const cycleStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const cycleEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
  const metrics: UsageSnapshot["metrics"] = {};
  if (databaseSize !== undefined) metrics.databaseSize = { current: databaseSize };
  if (storageBytes !== undefined) metrics.storageSize = { current: storageBytes / 1e9 };
  const snapshot: UsageSnapshot = { planTier, cycleStart, cycleEnd, asOf: now.toISOString(), metrics };
  const activityBuckets = isBillingRecord(activity) && !activity.error && Array.isArray(activity.result) ? activity.result.length : null;
  return { projectName: typeof project.name === "string" ? project.name : ref, snapshot, activityBuckets };
}
