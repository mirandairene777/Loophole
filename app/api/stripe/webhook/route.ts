import type Stripe from "stripe";
import { billingError, billingJson, BillingRequestError } from "@/src/lib/billing-http";
import { stripeWorkspace } from "@/src/lib/stripe-workspace";
import { isUuid, workspaceAdmin } from "@/src/lib/workspace-server";

export async function POST(request: Request) {
  try {
    const signature = request.headers.get("stripe-signature");
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) throw new BillingRequestError(503, "Stripe webhooks are not configured.");
    if (!signature) throw new BillingRequestError(400, "Missing Stripe signature.");
    const { stripe, price } = stripeWorkspace();
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(await request.text(), signature, secret);
    } catch {
      throw new BillingRequestError(400, "Invalid Stripe signature.");
    }
    let subscription: Stripe.Subscription;
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      if (session.mode !== "subscription" || !session.subscription || !isUuid(session.metadata?.workspace_id)) return billingJson({ received: true });
      subscription = await stripe.subscriptions.retrieve(typeof session.subscription === "string" ? session.subscription : session.subscription.id);
      if (subscription.metadata.workspace_id !== session.metadata.workspace_id) return billingJson({ received: true });
    } else if (event.type === "customer.subscription.updated") {
      if (!isUuid(event.data.object.metadata.workspace_id)) return billingJson({ received: true });
      subscription = await stripe.subscriptions.retrieve(event.data.object.id);
    } else if (event.type === "customer.subscription.deleted") {
      subscription = event.data.object;
    } else return billingJson({ received: true });
    const workspaceId = subscription.metadata.workspace_id;
    if (!isUuid(workspaceId)) return billingJson({ received: true });
    const customer = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
    const { error } = await workspaceAdmin().rpc("apply_loophole_subscription", {
      p_workspace: workspaceId, p_customer: customer, p_subscription: subscription.id, p_status: subscription.status,
      p_is_pro: (subscription.status === "active" || subscription.status === "trialing")
        && subscription.items.data.some((item) => item.price.id === price),
      p_event_created: event.created,
    });
    if (error) throw new BillingRequestError(503, "The subscription update could not be recorded.");
    return billingJson({ received: true });
  } catch (error) {
    return billingError(error);
  }
}
