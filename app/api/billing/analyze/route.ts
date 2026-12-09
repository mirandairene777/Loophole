import { billingError, billingJson, BillingRequestError, readBillingRequest } from "@/src/lib/billing-http";
import { calculateBurnTrajectory, isPlanTier, spikeDemo } from "@/src/lib/billing-predictor";
import { isProjectRef, loadSupabaseUsage } from "@/src/lib/billing-supabase";

export async function POST(request: Request) {
  try {
    const input = await readBillingRequest(request);
    if (input.mode === "demo_spike") {
      if (input.planTier !== undefined && !isPlanTier(input.planTier)) throw new BillingRequestError(400, "Choose Free or Pro.");
      const snapshot = spikeDemo(isPlanTier(input.planTier) ? input.planTier : "pro");
      return billingJson({ source: "demo_spike", snapshot, forecast: calculateBurnTrajectory(snapshot) });
    }
    const { projectRef, accessToken, planTier } = input;
    if (!isProjectRef(projectRef) || !isPlanTier(planTier) || typeof accessToken !== "string" || !/^[A-Za-z0-9._~-]{16,2048}$/.test(accessToken)) {
      throw new BillingRequestError(400, "Enter a Supabase project reference, a scoped access token, and a plan.");
    }
    const { snapshot, projectName, activityBuckets } = await loadSupabaseUsage(projectRef, accessToken, planTier);
    const forecast = Object.keys(snapshot.metrics).length ? calculateBurnTrajectory(snapshot) : null;
    return billingJson({ source: "supabase", projectRef, projectName, activityBuckets, snapshot, forecast });
  } catch (error) {
    return billingError(error);
  }
}
