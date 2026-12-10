import { createHash } from "node:crypto";
import { takeAiQuota } from "@/lib/ai/rate-limit";
import { billingError, billingJson, BillingRequestError, readBillingRequest } from "@/src/lib/billing-http";
import { billingAlertResource, calculateBurnTrajectory, isPlanTier, readUsageSnapshot, spikeDemo } from "@/src/lib/billing-predictor";
import { billingWebhook, sendBillingWebhook } from "@/src/lib/billing-webhook";
import { workspaceUser } from "@/src/lib/workspace-server";

export async function POST(request: Request) {
  try {
    const input = await readBillingRequest(request);
    const { mode, projectRef } = input;
    if (mode !== "test") throw new BillingRequestError(402, "Manage saved and scheduled alerts in Pro Workspace.");
    if (typeof projectRef !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(projectRef)) throw new BillingRequestError(400, "Enter a project reference.");
    const threshold = input.threshold ?? 80;
    if (typeof threshold !== "number" || !Number.isInteger(threshold) || threshold < 50 || threshold > 95) {
      throw new BillingRequestError(400, "Choose a threshold between 50% and 95%.");
    }
    const target = billingWebhook(input.webhookUrl);
    if (target.provider === "json") await workspaceUser();
    const destination = createHash("sha256").update(target.url.origin + target.url.pathname).digest("hex");
    const quota = await takeAiQuota({ "billing-test:global": 30, [`billing-test:destination:${destination}`]: 2 });
    if (quota === null) throw new BillingRequestError(503, "Test alerts are temporarily unavailable.");
    if (!quota) {
      throw new BillingRequestError(429, "Wait a minute before sending another test alert.");
    }
    let snapshot;
    try {
      snapshot = input.snapshot === undefined ? spikeDemo(isPlanTier(input.planTier) ? input.planTier : "pro") : readUsageSnapshot(input.snapshot);
    } catch {
      throw new BillingRequestError(400, "Provide a valid billing snapshot.");
    }
    const forecast = calculateBurnTrajectory(snapshot);
    const resource = billingAlertResource(forecast, threshold) ?? forecast.primaryCostDriver;
    if (!resource) throw new BillingRequestError(400, "The forecast has no metrics to include.");
    await sendBillingWebhook(target, projectRef, resource, threshold, true);
    return billingJson({ sent: true, metric: resource.key });
  } catch (error) {
    return billingError(error);
  }
}
