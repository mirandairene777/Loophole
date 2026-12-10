import { takeAiQuota } from "@/lib/ai/rate-limit";
import { analyzeRlsSchema } from "@/src/lib/rls-analyzer";
import { billingError, billingJson, BillingRequestError, readBillingRequest } from "@/src/lib/billing-http";
import { calculateBurnTrajectory, readUsageSnapshot } from "@/src/lib/billing-predictor";

import { isUuid, requireOwner, workspaceAccess, workspaceAdmin, workspaceUser, type WorkspaceRole } from "@/src/lib/workspace-server";

type WorkspaceMembership = {
  role: WorkspaceRole;
  workspaces: { id: string; name: string };
};

function nameFor(value: unknown, fallback = "") {
  const name = typeof value === "string" ? value.trim() : fallback;
  if (!name || name.length > 120) throw new BillingRequestError(400, "Enter a name of 1–120 characters.");
  return name;
}

export async function POST(request: Request) {
  try {
    const input = await readBillingRequest(request, 384_000);
    const user = await workspaceUser();
    const quota = await takeAiQuota({ [`workspace:${user.id}`]: 45 });
    if (quota === null) throw new BillingRequestError(503, "Workspaces are temporarily unavailable.");
    if (!quota) throw new BillingRequestError(429, "Wait a minute before retrying.");
    const admin = workspaceAdmin();
    if (input.action === "list") {
      const { data, error } = await admin.from("workspace_members").select("role,workspaces(id,name)")
        .eq("user_id", user.id).order("workspace_id").returns<WorkspaceMembership[]>();
      if (error) throw new BillingRequestError(503, "Workspaces could not be loaded. Check the workspace migration.");
      return billingJson({ userId: user.id, workspaces: data.map(({ role, workspaces }) => ({
        ...workspaces, role,
      })) });
    }
    if (input.action === "create") {
      const { data, error } = await admin.rpc("create_loophole_workspace", { p_owner: user.id, p_name: nameFor(input.name) });
      if (error) throw new BillingRequestError(503, "The workspace could not be created.");
      return billingJson({ id: data }, 201);
    }

    const workspace = await workspaceAccess(admin, input.workspaceId, user.id);
    if (input.action === "history") {
      const { data: history, error } = await admin.from("project_snapshots")
        .select("id,project_name,snapshot_type,critical_count,projected_overage_usd,created_at")
        .eq("workspace_id", workspace.id).order("created_at", { ascending: false }).limit(30);
      if (error) throw new BillingRequestError(503, "Workspace history could not be loaded.");
      return billingJson({ history });
    }
    if (input.action === "snapshot") {
      if (!isUuid(input.snapshotId)) throw new BillingRequestError(400, "Choose a snapshot.");
      const { data, error } = await admin.from("project_snapshots").select("summary_json")
        .eq("workspace_id", workspace.id).eq("id", input.snapshotId).maybeSingle();
      if (error || !data) throw new BillingRequestError(404, "The snapshot could not be loaded.");
      return billingJson({ summary: data.summary_json });
    }
    if (input.action === "add_member") {
      requireOwner(workspace, user.id);
      if (!isUuid(input.userId) || input.userId === user.id) throw new BillingRequestError(400, "Enter a teammate’s Loophole account ID.");
      const { error } = await admin.from("workspace_members").upsert({ workspace_id: workspace.id, user_id: input.userId, role: "member" },
        { onConflict: "workspace_id,user_id", ignoreDuplicates: true });
      if (error) throw new BillingRequestError(400, "The teammate could not be added. Check their Loophole account ID.");
      return billingJson({ saved: true });
    }
    if (input.action === "save_snapshot") {
      let summary: object;
      let critical = 0;
      let overage = 0;
      if (input.snapshotType === "rls_audit") {
        if (typeof input.sql !== "string" || !input.sql.trim() || input.sql.length > 80_000) throw new BillingRequestError(400, "Provide SQL up to 80,000 characters.");
        const result = analyzeRlsSchema(input.sql);
        if (result.error) throw new BillingRequestError(400, `Fix the SQL syntax on line ${result.error.line} before saving.`);
        critical = result.findings.filter((finding) => finding.state === "EXPOSED_RLS_OFF").length;
        summary = { sql: input.sql, findings: result.findings, tableCount: result.tables.length };
      } else if (input.snapshotType === "billing_forecast") {
        try {
          const snapshot = readUsageSnapshot(input.snapshot);
          const forecast = calculateBurnTrajectory(snapshot);
          critical = forecast.resources.filter((resource) => resource.risk === "CRITICAL_BREACH").length;
          overage = forecast.totalOverage;
          summary = { snapshot, forecast, source: "manual_save" };
        } catch { throw new BillingRequestError(400, "Provide a valid billing snapshot."); }
      } else throw new BillingRequestError(400, "Choose an RLS audit or billing forecast.");
      const { data, error } = await admin.rpc("save_loophole_snapshot", {
        p_workspace: workspace.id, p_actor: user.id, p_name: nameFor(input.projectName), p_type: input.snapshotType,
        p_summary: summary, p_critical: critical, p_overage: overage,
      });
      if (error) throw new BillingRequestError(503, "The snapshot could not be saved.");
      if (!data) throw new BillingRequestError(403, "Workspace membership is required to save history.");
      return billingJson({ saved: true }, 201);
    }
    throw new BillingRequestError(400, "Choose a workspace action.");
  } catch (error) {
    return billingError(error);
  }
}
