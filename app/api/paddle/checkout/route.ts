import { takeAiQuota } from "@/lib/ai/rate-limit";
import { billingError, billingJson, BillingRequestError, readBillingRequest } from "@/src/lib/billing-http";
import { checkoutData, paddleWorkspace } from "@/src/lib/paddle-workspace";
import { requireOwner, workspaceAccess, workspaceAdmin, workspaceUser } from "@/src/lib/workspace-server";

export async function POST(request: Request) {
  try {
    const input = await readBillingRequest(request);
    const user = await workspaceUser();
    const quota = await takeAiQuota({ [`checkout:${user.id}`]: 8, "checkout:total": 60 });
    if (quota === null) throw new BillingRequestError(503, "Checkout is temporarily unavailable.");
    if (!quota) throw new BillingRequestError(429, "Wait a minute before retrying.");
    const workspace = await workspaceAccess(workspaceAdmin(), input.workspaceId, user.id);
    requireOwner(workspace, user.id);
    const hasPaddleSubscription = workspace.paddle_subscription_id && workspace.subscription_status !== "canceled";
    if (input.mode === "portal" || hasPaddleSubscription) {
      if (!workspace.paddle_customer_id) throw new BillingRequestError(404, "This workspace has no Paddle subscription to manage.");
      const { paddle } = paddleWorkspace();
      const session = await paddle.customerPortalSessions.create(workspace.paddle_customer_id,
        workspace.paddle_subscription_id ? [workspace.paddle_subscription_id] : []);
      return billingJson({ url: session.urls.general.overview });
    }
    if (workspace.stripe_subscription_id && !["inactive", "canceled", "incomplete_expired"].includes(workspace.subscription_status)
      && !workspace.paddle_subscription_id) {
      throw new BillingRequestError(409, "This workspace already has a legacy subscription. Manage it through the link in your billing receipt.");
    }
    if (input.plan !== "indie" && input.plan !== "pro") throw new BillingRequestError(400, "Choose Indie or Team.");
    const { prices, webhookSecret } = paddleWorkspace();
    return billingJson({ priceId: prices[input.plan], customData: checkoutData(workspace.id, user.id, input.plan, webhookSecret) });
  } catch (error) {
    return billingError(error);
  }
}
