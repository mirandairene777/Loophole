import "server-only";

import { isUuid, parseAudit } from "@/lib/ai";
import { demos } from "@/lib/demo";
import { architectureType, missingAuditProvenanceMigration, missingReadinessMigration, staticArchitecture } from "@/lib/readiness";
import type { System } from "@/lib/systems";
import { createClient } from "@/utils/supabase/server";
import { isFrontendReport } from "./grounding";
import { AiRequestError } from "./http";

export type SystemBrief = Pick<System, "id" | "user_id" | "title" | "tagline" | "description" | "tech_stack"
  | "feedback_needed" | "architecture_type" | "live_demo_url">;
export type CommunityFinding = { system_title: string; category: string; content: string; upvotes: number };
type Supabase = Awaited<ReturnType<typeof createClient>>;

const legacyAuditFields = "id,system_id,loopholes,defense_questions,created_at";
const scoredAuditFields = legacyAuditFields + ",readiness_score,verdict_summary,url_scan_notes";
export const auditFields = scoredAuditFields + ",server_generated";

export async function getSystemBrief(systemId: string, client: Supabase | null): Promise<SystemBrief> {
  const demo = demos.find(({ id }) => id === systemId);
  if (demo) return demo;

  if (!isUuid(systemId) || !client) throw new AiRequestError(404, "This system could not be found.");
  const fields = "id,user_id,title,tagline,description,tech_stack,feedback_needed,live_demo_url";
  const load = (columns: string) => client.from("systems").select(columns).eq("id", systemId).maybeSingle<SystemBrief>();
  let result = await load(fields + ",architecture_type");
  if (result.error && missingReadinessMigration(result.error)) result = await load(fields);
  const { data, error } = result;
  if (error) throw new AiRequestError(503, "The system description is temporarily unavailable.");
  if (!data) throw new AiRequestError(404, "This system could not be found.");
  return data;
}

export function publicBrief(system: SystemBrief) {
  return {
    architecture_type: architectureType(system.architecture_type),
    title: system.title.slice(0, 100),
    tagline: system.tagline.slice(0, 180),
    description: system.description.slice(0, 6000),
    tech_stack: system.tech_stack.slice(0, 20).map((tag) => tag.slice(0, 80)),
    feedback_needed: system.feedback_needed.slice(0, 20).map((tag) => tag.slice(0, 80)),
  };
}

export async function getSavedAudit(systemId: string, architecture: ReturnType<typeof architectureType>) {
  const client = await createClient();
  const query = (fields: string) => client.from("ai_audits").select(fields).eq("system_id", systemId).maybeSingle();
  const { data, error } = await query(auditFields);
  if (error) {
    if (missingAuditProvenanceMigration(error)) {
      const previous = await query(scoredAuditFields);
      if (!previous.error) return {
        audit: parseAudit(previous.data),
        unavailable: "Audit generation is temporarily unavailable while publishing permissions are updated.",
      };
      if (!missingReadinessMigration(previous.error)) return { audit: null, unavailable: "The audit is temporarily unavailable." };
    }
    if (missingReadinessMigration(error) || missingAuditProvenanceMigration(error)) {
      const legacy = await query(legacyAuditFields);
      return {
        audit: architecture === staticArchitecture ? null : parseAudit(legacy.data),
        unavailable: "Apply the Phase 5 migration to enable readiness scores.",
      };
    }
    const missing = ["42P01", "PGRST205"].includes(error.code);
    return { audit: null, unavailable: missing ? "Apply the Phase 3 migration to enable audits." : "The audit is temporarily unavailable." };
  }
  const audit = parseAudit(data);
  return {
    audit: audit && (!audit.server_generated || architecture !== staticArchitecture || isFrontendReport(audit)) ? audit : null,
    unavailable: null,
  };
}
