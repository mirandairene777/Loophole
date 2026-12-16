import { streamDraftReview } from "@/lib/ai/gemini";
import { AiRequestError, aiErrorResponse, readAiRequest } from "@/lib/ai/http";
import { takeAiQuota } from "@/lib/ai/rate-limit";
import { getViewer } from "@/lib/data";

export const maxDuration = 35;

export async function POST(request: Request) {
  try {
    const {draft} = await readAiRequest(request);
    if (typeof draft !== "string" || !draft.trim() || draft.length > 21000)
      throw new AiRequestError(400,"Enter up to 21,000 characters.");
    const viewer = await getViewer();
    if (!viewer) throw new AiRequestError(401,"Sign in to run an AI review.");
    const quota = await takeAiQuota({["audit:"+viewer.user.id]:6,"audit:total":30});
    if (quota === null) throw new AiRequestError(503,"AI reviews are unavailable.");
    if (!quota) throw new AiRequestError(429,"Try again in a minute.",60);
    const chunks = await streamDraftReview(draft);
    const encoder = new TextEncoder();
    return new Response(new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of chunks) {
            if (request.signal.aborted) break;
            if (chunk.text) controller.enqueue(encoder.encode(chunk.text));
          }
          controller.close();
        } catch { controller.error(new Error("Review interrupted")); }
      }
    }),{headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"private, no-store"}});
  } catch(error) { return aiErrorResponse(error); }
}
