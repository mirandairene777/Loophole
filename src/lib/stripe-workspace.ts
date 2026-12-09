import "server-only";
import Stripe from "stripe";
import { BillingRequestError } from "./billing-http";

export function stripeWorkspace() {
  const key = process.env.STRIPE_SECRET_KEY;
  const price = process.env.STRIPE_WORKSPACE_PRICE_ID;
  if (!key || !price) throw new BillingRequestError(503, "Workspace checkout is not configured.");
  return { stripe: new Stripe(key, { timeout: 8000, maxNetworkRetries: 1 }), price };
}

export function workspaceReturnUrl() {
  try {
    const url = new URL(process.env.LOOPHOLE_APP_URL ?? "");
    if (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) return new URL("/billing", url);
  } catch { /* Configuration errors are reported without exposing values. */ }
  throw new BillingRequestError(503, "The workspace return URL is not configured.");
}
