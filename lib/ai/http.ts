import "server-only";

import { isRecord } from "@/lib/ai";

export class AiRequestError extends Error {
  constructor(readonly status: number, message: string, readonly retryAfter?: number) {
    super(message);
  }
}

export async function readAiRequest(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    throw new AiRequestError(403, "Open Loophole to use the system critic.");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" || !request.body) {
    throw new AiRequestError(400, "Send a JSON request.");
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 64_000) {
        void reader.cancel().catch(() => undefined);
        throw new AiRequestError(413, "This request is too long. Shorten the conversation.");
      }
      text += decoder.decode(value, { stream: true });
    }
    const input: unknown = JSON.parse(text + decoder.decode());
    if (!isRecord(input)) throw new Error("Expected a JSON object");
    return input;
  } catch (error) {
    if (error instanceof AiRequestError) throw error;
    throw new AiRequestError(400, "The request contains invalid JSON.");
  } finally {
    reader.releaseLock();
  }
}

export function aiErrorResponse(error: unknown) {
  if (error instanceof AiRequestError) {
    const headers = error.retryAfter ? { "Retry-After": String(error.retryAfter) } : undefined;
    return Response.json({ error: error.message }, { status: error.status, headers });
  }
  console.error("Unexpected Loophole AI route failure");
  return Response.json({ error: "The AI request could not finish. Try again shortly." }, { status: 500 });
}
