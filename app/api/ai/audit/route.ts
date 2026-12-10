import { isUuid, parseAudit } from "@/lib/ai";
import { auditFields, getSystemBrief, type CommunityFinding } from "@/lib/ai/data";
import { generateAudit, isGeminiConfigured } from "@/lib/ai/gemini";
import { isFrontendReport } from "@/lib/ai/grounding";
import { AiRequestError, aiErrorResponse, readAiRequest } from "@/lib/ai/http";
import { scanLiveUrl } from "@/lib/ai/live-url";
import { takeAiQuota } from "@/lib/ai/rate-limit";
import { missingAuditProvenanceMigration, missingReadinessMigration, staticArchitecture } from "@/lib/readiness";
import { createServiceClient } from "@/utils/supabase/admin";
import { isConfigured } from "@/utils/supabase/config";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 45;

export async function POST(request: Request) {
  try {
    const { systemId, onlyIfMissing } = await readAiRequest(request);
    if (!isUuid(systemId)) throw new AiRequestError(400, "Choose a published system to audit.");
    if (!isConfigured) throw new AiRequestError(503, "Connect Supabase before running an audit.");

    const client = await createClient();
    const { data: { user } } = await client.auth.getUser();
    if (!user || user.is_anonymous) throw new AiRequestError(401, "Sign in with a member account to audit your system.");
    const system = await getSystemBrief(systemId, client);
    if (system.user_id !== user.id) throw new AiRequestError(403, "Only the creator can run this system’s audit.");

    const existing = await client.from("ai_audits").select(auditFields).eq("system_id", systemId).maybeSingle();
    if (existing.error) {
      if (missingAuditProvenanceMigration(existing.error)) {
        throw new AiRequestError(503, "Apply the audit provenance migration before generating audits.");
      }
      if (missingReadinessMigration(existing.error)) {
        throw new AiRequestError(503, "Apply the Phase 5 migration before generating readiness scores.");
      }
      const missing = ["42P01", "PGRST205"].includes(existing.error.code);
      throw new AiRequestError(503, missing ? "Apply the Phase 3 migration before generating audits." : "The audit could not be loaded.");
    }
    const previous = parseAudit(existing.data);
    if (onlyIfMissing === true && previous?.server_generated && previous.readiness_score !== null
      && (system.architecture_type !== staticArchitecture || isFrontendReport(previous))) {
      return Response.json({ audit: previous });
    }
    if (!isGeminiConfigured()) throw new AiRequestError(503, "Configure GEMINI_API_KEY on the server to generate an audit.");
    const writer = createServiceClient();
    if (!writer) throw new AiRequestError(503, "Audit publishing is temporarily unavailable.");
    const quota = await takeAiQuota({ ["audit:" + user.id]: 6, "audit:total": 30 });
    if (quota === null) throw new AiRequestError(503, "Audit capacity is temporarily unavailable.");
    if (!quota) throw new AiRequestError(429, "The audit request limit was reached. Try again in a minute.", 60);

    const reserved = await client.rpc("reserve_ai_audit", { target_system_id: systemId });
    if (reserved.error) throw new AiRequestError(503, "The audit could not be started. Check the Phase 3 migration.");
    if (!reserved.data) throw new AiRequestError(429, "An audit was started recently. Check again in 45 seconds.", 45);

    const [community, schema, urlScan] = await Promise.all([
      client.rpc("ai_community_context", { target_system_id: systemId }).returns<CommunityFinding[]>(),
      client.rpc("get_owned_system_schema", { target_system_id: systemId }),
      scanLiveUrl(system.live_demo_url),
    ]);
    if (community.error || !Array.isArray(community.data)) {
      throw new AiRequestError(503, "Community findings are temporarily unavailable.");
    }

    if (schema.error) throw new AiRequestError(503, "The system schema could not be loaded. Check the Phase 4 migration.");
    const report = await generateAudit(system, community.data, typeof schema.data === "string" ? schema.data : null, urlScan);
    const { data, error } = await writer.from("ai_audits")
      .upsert({ system_id: systemId, ...report, url_scan_notes: urlScan, server_generated: true }, { onConflict: "system_id" })
      .select(auditFields)
      .single();

    const audit = parseAudit(data);
    if (error || !audit) throw new AiRequestError(503, "The audit could not be saved. Try again shortly.");
    return Response.json({ audit });
  } catch (error) {
    return aiErrorResponse(error);
  }
}
