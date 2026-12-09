import { createHash, randomBytes } from "node:crypto";
import { billingError, billingJson, BillingRequestError, readBillingRequest } from "@/src/lib/billing-http";
import { isBillingRecord } from "@/src/lib/billing-predictor";
import { workspaceAdmin } from "@/src/lib/workspace-server";

export async function POST(request: Request) {
  try {
    const { captchaToken } = await readBillingRequest(request, 4096);
    if (typeof captchaToken !== "string" || !captchaToken.length || captchaToken.length > 2048) {
      throw new BillingRequestError(400, "Complete guest verification before signing in.");
    }
    const secret = process.env.TURNSTILE_SECRET_KEY;
    const hostname = process.env.TURNSTILE_EXPECTED_HOSTNAME?.trim().toLowerCase() || "loophole-liard.vercel.app";
    if (!secret) throw new BillingRequestError(503, "Guest verification is unavailable.");
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: captchaToken }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new BillingRequestError(503, "Guest verification is unavailable.");
    const verification: unknown = await response.json();
    if (!isBillingRecord(verification) || verification.success !== true || verification.action !== "loophole_guest"
      || verification.hostname !== hostname) {
      throw new BillingRequestError(403, "Guest verification failed. Try a new challenge.");
    }
    const bytes = randomBytes(32);
    const { error } = await workspaceAdmin().from("guest_verifications").insert({
      proof_hash: createHash("sha256").update(bytes).digest("hex"),
      challenge_hash: createHash("sha256").update(captchaToken).digest("hex"),
    });
    if (error?.code === "23505") throw new BillingRequestError(403, "This challenge has already been used.");
    if (error) throw new BillingRequestError(503, "Guest verification is unavailable.");
    return billingJson({ proof: bytes.toString("hex") });
  } catch (error) {
    return billingError(error);
  }
}
