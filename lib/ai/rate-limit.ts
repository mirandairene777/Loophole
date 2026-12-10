import "server-only";
import { createServiceClient } from "@/utils/supabase/admin";

export async function takeAiQuota(limits: Record<string, number>): Promise<boolean | null> {
  const client = createServiceClient();
  if (!client) return null;
  const { data, error } = await client.rpc("take_loophole_request_quota", { p_limits: limits });
  if (error || typeof data !== "boolean") {
    console.error("Shared request quota unavailable", { code: error?.code });
    return null;
  }
  return data;
}
