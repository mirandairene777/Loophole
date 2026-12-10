import { generateSchemaDiff } from "@/lib/ai/gemini";
import { AiRequestError, aiErrorResponse } from "@/lib/ai/http";
import { takeAiQuota } from "@/lib/ai/rate-limit";
import { billingError, BillingRequestError, readBillingRequest } from "@/src/lib/billing-http";
import { workspaceUser } from "@/src/lib/workspace-server";

export const maxDuration = 35;

export async function POST(request: Request) {
  try {
    const user = await workspaceUser();
    const { before, after } = await readBillingRequest(request, 384_000);
    if (typeof before !== "string" || !before.trim() || before.length > 40_000 ||
        typeof after !== "string" || !after.trim() || after.length > 40_000) {
      throw new AiRequestError(400, "Enter two schemas of up to 40,000 characters each.");
    }
    if (before.trim() === after.trim()) return Response.json({ summary: "The schemas are identical." });

    const quota = await takeAiQuota({ [`schema-diff:${user.id}`]: 6, "schema-diff:total": 30 });
    if (quota === null) throw new AiRequestError(503, "Schema comparison is temporarily unavailable.");
    if (!quota) throw new AiRequestError(429, "Wait a minute before comparing schemas again.", 60);
    return Response.json({ summary: await generateSchemaDiff(before, after) });
  } catch (error) {
    return error instanceof BillingRequestError ? billingError(error) : aiErrorResponse(error);
  }
}
