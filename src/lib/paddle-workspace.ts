import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Environment, Paddle } from "@paddle/paddle-node-sdk";
import { BillingRequestError } from "./billing-http";
import { isUuid } from "./workspace-server";

export type PaddlePlan = "indie" | "pro";

export function paddleWorkspace() {
  const environment = process.env.NEXT_PUBLIC_PADDLE_ENV;
  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  const key = process.env.PADDLE_API_KEY;
  const webhookSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const prices = { indie: process.env.PADDLE_INDIE_PRICE_ID, pro: process.env.PADDLE_TEAM_PRICE_ID };
  if ((environment !== "sandbox" && environment !== "production") || !token || !key || !webhookSecret
    || !prices.indie || !prices.pro || prices.indie === prices.pro
    || !token.startsWith(environment === "sandbox" ? "test_" : "live_")
    || (process.env.VERCEL_ENV === "production" && environment !== "production")) {
    throw new BillingRequestError(503, "Workspace billing is temporarily unavailable.");
  }
  return { paddle: new Paddle(key, { environment: environment === "sandbox" ? Environment.sandbox : Environment.production }),
    environment, webhookSecret, prices: { indie: prices.indie, pro: prices.pro } };
}

function binding(workspaceId: string, userId: string, plan: PaddlePlan, secret: string) {
  return createHmac("sha256", secret).update(`workspace-checkout:v1:${workspaceId}:${userId}:${plan}`).digest("hex");
}

export function checkoutData(workspaceId: string, userId: string, plan: PaddlePlan, secret: string) {
  return { workspace_id: workspaceId, user_id: userId, target_plan: plan,
    workspace_binding: binding(workspaceId, userId, plan, secret) };
}

export function readCheckoutData(value: unknown, secret: string) {
  if (!value || typeof value !== "object") return null;
  const { workspace_id, user_id, target_plan, workspace_binding } = value as Record<string, unknown>;
  if (!isUuid(workspace_id) || !isUuid(user_id) || (target_plan !== "indie" && target_plan !== "pro")
    || typeof workspace_binding !== "string" || !/^[a-f0-9]{64}$/.test(workspace_binding)) return null;
  const expected = binding(workspace_id, user_id, target_plan, secret);
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(workspace_binding, "hex"))
    ? { workspaceId: workspace_id, userId: user_id, plan: target_plan } : null;
}
