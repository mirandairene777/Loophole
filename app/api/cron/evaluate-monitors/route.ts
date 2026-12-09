import { timingSafeEqual } from "node:crypto";
import { billingError, billingJson, BillingRequestError } from "@/src/lib/billing-http";
import { billingAlertResource, calculateBurnTrajectory, readUsageSnapshot, type PlanTier } from "@/src/lib/billing-predictor";
import { loadSupabaseUsage } from "@/src/lib/billing-supabase";
import { billingWebhook, sendBillingWebhook } from "@/src/lib/billing-webhook";
import { decryptSecret } from "@/src/lib/vault";
import { workspaceAdmin } from "@/src/lib/workspace-server";

export const maxDuration = 60;

interface ClaimedMonitor {
  id: string;
  user_id: string;
  workspace_id: string;
  project_ref: string;
  project_name: string;
  plan_tier: PlanTier;
  alert_threshold_pct: number;
  encrypted_pat: string;
  webhook_url: string;
  manual_baseline: unknown;
  check_claim_id: string;
}

async function checkMonitor(admin: ReturnType<typeof workspaceAdmin>, monitor: ClaimedMonitor) {
  let status: "safe" | "watch" | "critical_breach" | "error" = "error";
  let sent = false;
  try {
    const now = new Date();
    const live = await loadSupabaseUsage(monitor.project_ref, decryptSecret(monitor.encrypted_pat), monitor.plan_tier, now);
    const snapshot = live.snapshot;
    let baselineAsOf: string | undefined;
    if (monitor.manual_baseline) {
      const baseline = readUsageSnapshot(monitor.manual_baseline);
      if (baseline.planTier === monitor.plan_tier && Date.parse(baseline.asOf) <= now.getTime() && now.getTime() < Date.parse(baseline.cycleEnd)) {
        snapshot.cycleStart = baseline.cycleStart;
        snapshot.cycleEnd = baseline.cycleEnd;
        snapshot.metrics = { ...baseline.metrics, ...snapshot.metrics };
        baselineAsOf = baseline.asOf;
      }
    }
    const forecast = calculateBurnTrajectory(snapshot);
    const critical = forecast.resources.filter((resource) => resource.risk === "CRITICAL_BREACH").length;
    const { data, error } = await admin.rpc("save_loophole_snapshot", {
      p_workspace: monitor.workspace_id, p_actor: monitor.user_id, p_name: monitor.project_name, p_type: "billing_forecast",
      p_summary: { snapshot, forecast, source: "scheduled", baselineAsOf }, p_critical: critical, p_overage: forecast.totalOverage,
    });
    if (error || !data) throw new Error();
    const resource = billingAlertResource(forecast, monitor.alert_threshold_pct);
    if (resource && resource.risk !== "SAFE") {
      const target = billingWebhook(monitor.webhook_url);
      const slot = await admin.rpc("reserve_loophole_alert", { p_id: monitor.id, p_claim: monitor.check_claim_id });
      if (slot.error) throw new Error();
      if (slot.data === true) {
        await sendBillingWebhook(target, monitor.project_ref, resource, monitor.alert_threshold_pct, false);
        sent = true;
      }
    }
    status = critical ? "critical_breach" : forecast.resources.some((item) => item.risk === "WATCH") ? "watch" : "safe";
  } catch {
    // Credentials, provider response bodies, and webhook URLs stay out of logs.
  }
  const { error } = await admin.from("billing_monitors").update({
    last_checked_at: new Date().toISOString(), last_status: status, check_claim_id: null, check_claim_expires_at: null,
    ...(sent ? { last_alerted_at: new Date().toISOString(), alert_reserved_at: null } : {}),
  }).eq("id", monitor.id).eq("check_claim_id", monitor.check_claim_id);
  return { status: error ? "error" : status, sent };
}

export async function GET(request: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    const expected = Buffer.from(`Bearer ${secret ?? ""}`);
    const received = Buffer.from(request.headers.get("authorization") ?? "");
    if (!secret || received.length !== expected.length || !timingSafeEqual(expected, received)) {
      throw new BillingRequestError(401, "Unauthorized.");
    }
    const admin = workspaceAdmin();
    const outcomes: Awaited<ReturnType<typeof checkMonitor>>[] = [];
    let guestCleanup: { deleted: number; deferred: number };
    try {
      const { data, error } = await admin.rpc("claim_loophole_monitors", { p_limit: 16 });
      if (error) throw new BillingRequestError(503, "Due monitors could not be loaded.");
      const monitors: ClaimedMonitor[] = data ?? [];
      for (let index = 0; index < monitors.length; index += 8) {
        outcomes.push(...await Promise.all(monitors.slice(index, index + 8).map((monitor) => checkMonitor(admin, monitor))));
      }
    } finally {
      const { data, error } = await admin.rpc("cleanup_expired_guests");
      if (error) throw new BillingRequestError(503, "Expired guest accounts could not be cleaned up.");
      guestCleanup = data;
    }
    return billingJson({
      checked: outcomes.length, sent: outcomes.filter(({ sent }) => sent).length,
      errors: outcomes.filter(({ status }) => status === "error").length,
      guestsDeleted: guestCleanup.deleted, guestsDeferred: guestCleanup.deferred,
    });
  } catch (error) {
    return billingError(error);
  }
}
