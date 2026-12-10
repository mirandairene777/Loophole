import { EventName } from "@paddle/paddle-node-sdk";
import { billingError, billingJson, BillingRequestError } from "@/src/lib/billing-http";
import { paddleWorkspace, readCheckoutData } from "@/src/lib/paddle-workspace";
import { workspaceAdmin } from "@/src/lib/workspace-server";

export async function POST(request: Request) {
  try {
    const signature = request.headers.get("paddle-signature");
    if (!signature) throw new BillingRequestError(400, "Missing Paddle signature.");
    const { paddle, webhookSecret, prices } = paddleWorkspace();
    const body = await request.text();
    if (body.length > 256_000) throw new BillingRequestError(413, "Webhook body is too large.");
    const event = await paddle.webhooks.unmarshal(body, webhookSecret, signature).catch(() => null);
    if (!event) throw new BillingRequestError(400, "Invalid Paddle webhook.");

    switch (event.eventType) {
      case EventName.SubscriptionCreated:
      case EventName.SubscriptionActivated:
      case EventName.SubscriptionUpdated:
      case EventName.SubscriptionCanceled:
      case EventName.SubscriptionPastDue:
      case EventName.SubscriptionPaused:
      case EventName.SubscriptionResumed:
        break;
      default:
        return billingJson({ received: true });
    }

    const subscription = event.data;
    const admin = workspaceAdmin();
    const linked = await admin.from("workspaces").select("id,owner_id")
      .eq("paddle_subscription_id", subscription.id).eq("paddle_customer_id", subscription.customerId).maybeSingle();
    if (linked.error) throw new BillingRequestError(503, "The subscription could not be matched.");
    const checkout = linked.data
      ? { workspaceId: linked.data.id, userId: linked.data.owner_id }
      : readCheckoutData(subscription.customData, webhookSecret);
    if (!checkout) return billingJson({ received: true });
    const priceIds = subscription.items.map((item) => item.price?.id);
    const plan = priceIds.includes(prices.pro) ? "pro" : priceIds.includes(prices.indie) ? "indie" : "free";
    const status = event.eventType === EventName.SubscriptionCanceled ? "canceled" : subscription.status;
    const entitled = status === "active" || status === "trialing";
    if (!linked.data && entitled && (plan === "free" || !("plan" in checkout) || plan !== checkout.plan)) {
      return billingJson({ received: true });
    }
    const { error } = await admin.rpc("apply_loophole_paddle_subscription", {
      p_workspace: checkout.workspaceId, p_owner: checkout.userId, p_customer: subscription.customerId,
      p_subscription: subscription.id, p_status: status, p_plan: entitled ? plan : "free", p_event_at: event.occurredAt,
    });
    if (error) throw new BillingRequestError(503, "The subscription update could not be recorded.");
    return billingJson({ received: true });
  } catch (error) {
    return billingError(error);
  }
}
