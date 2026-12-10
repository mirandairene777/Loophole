import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { parseChatMessages, personas } from "@/lib/ai";
import { getSystemBrief } from "@/lib/ai/data";
import { generatePanelistReply, isGeminiConfigured } from "@/lib/ai/gemini";
import { AiRequestError, aiErrorResponse, readAiRequest } from "@/lib/ai/http";
import { takeAiQuota } from "@/lib/ai/rate-limit";
import { isConfigured } from "@/utils/supabase/config";
import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 35;

function visitorBucket(request: Request) {
  const ip = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() : undefined;
  return ip && isIP(ip) ? createHash("sha256").update(ip).digest("base64url") : "shared";
}

export async function POST(request: Request) {
  try {
    const input = await readAiRequest(request);
    const persona = personas.find((value) => value === input.persona);
    const messages = parseChatMessages(input.messages);
    if (typeof input.systemId !== "string" || input.systemId.length > 64 || !persona || !messages) {
      throw new AiRequestError(400, "Choose a system and persona, then send a short message.");
    }
    if (!isGeminiConfigured()) throw new AiRequestError(503, "Configure GEMINI_API_KEY on the server to enable the simulator.");

    const client = isConfigured ? await createClient() : null;
    const session = client ? await client.auth.getUser() : null;
    const userId = session?.data.user?.id;
    const bucket = userId ? "user:" + userId : "visitor:" + visitorBucket(request);
    const quota = await takeAiQuota({ ["panel:" + bucket]: 10, "panel:total": 60 });
    if (quota === null) throw new AiRequestError(503, "The simulator is temporarily unavailable.");
    if (!quota) {
      throw new AiRequestError(429, "The simulator has reached its request limit. Try again in a minute.", 60);
    }

    const system = await getSystemBrief(input.systemId, client);
    return Response.json({ reply: await generatePanelistReply(system, persona, messages) });
  } catch (error) {
    return aiErrorResponse(error);
  }
}
