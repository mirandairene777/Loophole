import { isBillingRecord } from "./billing-predictor";

export class BillingRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function readBillingRequest(request: Request, byteLimit = 32_000) {
  if (request.headers.get("sec-fetch-site") === "cross-site") throw new BillingRequestError(403, "Open Loophole to use billing controls.");
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" || !request.body) {
    throw new BillingRequestError(400, "Send a JSON object.");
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
      if (bytes > byteLimit) {
        void reader.cancel().catch(() => undefined);
        throw new BillingRequestError(413, "The request exceeds the input size limit.");
      }
      text += decoder.decode(value, { stream: true });
    }
    const result: unknown = JSON.parse(text + decoder.decode());
    if (!isBillingRecord(result)) throw new Error();
    return result;
  } catch (error) {
    if (error instanceof BillingRequestError) throw error;
    throw new BillingRequestError(400, "The request contains invalid JSON.");
  } finally {
    reader.releaseLock();
  }
}

export function billingJson(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function billingError(error: unknown) {
  return error instanceof BillingRequestError
    ? billingJson({ error: error.message }, error.status)
    : billingJson({ error: "The billing request could not finish. Try again shortly." }, 500);
}
