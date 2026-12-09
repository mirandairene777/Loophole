import "server-only";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { isConfigured, supabaseUrl } from "@/utils/supabase/config";
import { BillingRequestError } from "./billing-http";

export type WorkspaceRole = "owner" | "member";
export type WorkspacePlan = "free" | "pro";

export function workspaceAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !key) throw new BillingRequestError(503, "Loophole workspaces are not configured.");
  return createAdminClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function workspaceUser() {
  if (!isConfigured) throw new BillingRequestError(503, "Sign-in services are unavailable.");
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user || user.is_anonymous) throw new BillingRequestError(401, "Sign in to manage a workspace.");
  return user;
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

export async function workspaceAccess(admin: ReturnType<typeof workspaceAdmin>, workspaceId: unknown, userId: string) {
  if (!isUuid(workspaceId)) throw new BillingRequestError(400, "Choose a workspace.");
  const membership = await admin.from("workspace_members").select("role")
    .eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle();
  if (membership.error) throw new BillingRequestError(503, "The workspace could not be loaded.");
  if (!membership.data) throw new BillingRequestError(404, "The workspace could not be found.");
  const workspace = await admin.from("workspaces").select("id,owner_id,name,plan,stripe_customer_id,stripe_subscription_id,subscription_status")
    .eq("id", workspaceId).single();
  if (workspace.error) throw new BillingRequestError(503, "The workspace could not be loaded.");
  return { ...workspace.data, role: membership.data.role as WorkspaceRole };
}

export function requireOwner(workspace: { role: WorkspaceRole; owner_id: string }, userId: string) {
  if (workspace.role !== "owner" || workspace.owner_id !== userId) throw new BillingRequestError(403, "Only the workspace owner can do that.");
}

export function requirePro(workspace: { plan: string }) {
  if (workspace.plan !== "pro") throw new BillingRequestError(402, "Upgrade to Pro Workspace to use this feature.");
}
