import { takeAiQuota } from "@/lib/ai/rate-limit";
import { billingError, billingJson, BillingRequestError, readBillingRequest } from "@/src/lib/billing-http";
import { stripeWorkspace, workspaceReturnUrl } from "@/src/lib/stripe-workspace";
import { requireOwner, workspaceAccess, workspaceAdmin, workspaceUser } from "@/src/lib/workspace-server";

export async function POST(request: Request) {
  try {
    const input = await readBillingRequest(request);
    const user = await workspaceUser();
    const quota = await takeAiQuota({ [`checkout:${user.id}`]: 8, "checkout:total": 60 });
    if (quota === null) throw new BillingRequestError(503, "Checkout is temporarily unavailable.");
    if (!quota) throw new BillingRequestError(429, "Wait a minute before retrying.");
    const admin = workspaceAdmin();
    const workspace = await workspaceAccess(admin, input.workspaceId, user.id);
    requireOwner(workspace, user.id);
    const { stripe, price } = stripeWorkspace();
    const back = workspaceReturnUrl();
    back.searchParams.set("workspace", workspace.id);
    if (input.mode === "portal" || (workspace.stripe_subscription_id && !["canceled", "incomplete_expired"].includes(workspace.subscription_status))) {
      if (!workspace.stripe_customer_id) throw new BillingRequestError(404, "This workspace has no Stripe customer.");
      const portal = await stripe.billingPortal.sessions.create({ customer: workspace.stripe_customer_id, return_url: back.toString() });
      return billingJson({ url: portal.url });
    }
    const configuredPrice = await stripe.prices.retrieve(price);
    if (!configuredPrice.active || configuredPrice.currency !== "usd" || configuredPrice.unit_amount !== 2900
      || configuredPrice.recurring?.interval !== "month" || configuredPrice.recurring.interval_count !== 1
      || configuredPrice.recurring.usage_type !== "licensed") {
      throw new BillingRequestError(503, "The Stripe price must be an active USD $29 monthly price.");
    }
    let customer = workspace.stripe_customer_id;
    if (!customer) {
      const created = await stripe.customers.create({ metadata: { workspace_id: workspace.id } },
        { idempotencyKey: `workspace-customer-${workspace.id}` });
      const result = await admin.from("workspaces").update({ stripe_customer_id: created.id })
        .eq("id", workspace.id).is("stripe_customer_id", null).select("stripe_customer_id").maybeSingle();
      if (result.error) throw new BillingRequestError(503, "The workspace customer could not be saved.");
      customer = result.data?.stripe_customer_id ?? (await workspaceAccess(admin, workspace.id, user.id)).stripe_customer_id;
      if (!customer) throw new BillingRequestError(503, "The workspace customer could not be saved.");
    }
    const subscriptions = await stripe.subscriptions.list({ customer, status: "all", limit: 20 });
    if (subscriptions.data.some((subscription) => subscription.metadata.workspace_id === workspace.id
      && !["canceled", "incomplete_expired"].includes(subscription.status))) {
      const portal = await stripe.billingPortal.sessions.create({ customer, return_url: back.toString() });
      return billingJson({ url: portal.url });
    }
    const open = await stripe.checkout.sessions.list({ customer, status: "open", limit: 10 });
    const existing = open.data.find((session) => session.mode === "subscription" && session.metadata?.workspace_id === workspace.id
      && session.metadata?.price_id === price && session.url);
    if (existing) return billingJson({ url: existing.url });
    const session = await stripe.checkout.sessions.create({
      mode: "subscription", customer, client_reference_id: workspace.id,
      line_items: [{ price, quantity: 1 }], metadata: { workspace_id: workspace.id, price_id: price },
      subscription_data: { metadata: { workspace_id: workspace.id } },
      success_url: `${back}&checkout=complete`, cancel_url: `${back}&checkout=canceled`,
    }, { idempotencyKey: `workspace-checkout-${workspace.id}-${Math.floor(Date.now() / 60_000)}` });
    if (!session.url) throw new BillingRequestError(502, "Stripe did not return a checkout URL.");
    return billingJson({ url: session.url });
  } catch (error) {
    return billingError(error);
  }
}
