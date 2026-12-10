import { billingError, billingJson, BillingRequestError } from "@/src/lib/billing-http";
import { workspaceAdmin } from "@/src/lib/workspace-server";

export async function GET(request: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
      throw new BillingRequestError(401, "Unauthorized.");
    }

    const admin = workspaceAdmin();
    const [guests, quotas] = await Promise.all([
      admin.rpc("cleanup_expired_guests"),
      admin.rpc("prune_loophole_request_quotas"),
    ]);
    if (guests.error || quotas.error) throw new BillingRequestError(503, "Scheduled maintenance could not finish.");
    return billingJson({ guestsDeleted: guests.data.deleted, guestsDeferred: guests.data.deferred });
  } catch (error) {
    return billingError(error);
  }
}
