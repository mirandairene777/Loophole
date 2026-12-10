import { BillingRequestError } from "./billing-http";
import { billingMetrics, type ResourceForecast } from "./billing-predictor";

export class BillingDeliveryError extends BillingRequestError {
  constructor(readonly reason: "rate_limited" | "destination_rejected" | "delivery_unconfirmed", readonly retryAfterMs?: number) {
    super(502, "The webhook could not confirm delivery. Check the destination before retrying.");
  }
}

export function billingWebhook(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) throw new BillingRequestError(400, "Enter a valid HTTPS webhook URL.");
  let url: URL;
  try { url = new URL(value); } catch { throw new BillingRequestError(400, "Enter a valid HTTPS webhook URL."); }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) {
    throw new BillingRequestError(400, "Enter a valid HTTPS webhook URL without embedded credentials.");
  }
  const slack = ["hooks.slack.com", "hooks.slack-gov.com"].includes(url.hostname)
    && /^\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9_-]+$/.test(url.pathname);
  const discord = ["discord.com", "discordapp.com"].includes(url.hostname)
    && /^\/api(?:\/v\d+)?\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(url.pathname);
  const generic = (process.env.BILLING_WEBHOOK_HOSTS ?? "").split(",").some((host) => host.trim().toLowerCase() === url.hostname);
  if (!slack && !discord && !generic) {
    throw new BillingRequestError(400, "Use a Slack or Discord webhook, or an HTTPS host configured for JSON delivery.");
  }
  return { url, provider: slack ? "slack" : discord ? "discord" : "json" };
}

export async function sendBillingWebhook(target: ReturnType<typeof billingWebhook>, projectRef: string,
  resource: ResourceForecast, threshold: number, test: boolean) {
  const metric = billingMetrics[resource.key];
  const eta = resource.daysToLimit === null ? "No quota breach is projected."
    : resource.daysToLimit === 0 ? "Quota is reached or already exceeded."
      : `Quota breach in ${resource.daysToLimit.toFixed(1)} days.`;
  const velocity = `${resource.dailyRate >= 0 ? "+" : ""}${resource.dailyRate.toFixed(1)} ${metric.unit}/day`;
  const cost = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(resource.overageCost);
  const message = `🚨 [LOOPHOLE BILL GUARD${test ? " · TEST" : ""}] Project ${projectRef}: ${metric.label} is at ${resource.current.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${metric.unit} / ${resource.quota.toLocaleString("en-US")} ${metric.unit}. Velocity ${velocity}. ${eta} Estimated overage ${cost}.`;
  const data = target.provider === "slack" ? { text: message, unfurl_links: false, unfurl_media: false }
    : target.provider === "discord" ? { content: message, allowed_mentions: { parse: [] } }
      : { event: test ? "billing.test" : "billing.threshold", projectRef, threshold, resource, message };
  try {
    const response = await fetch(target.url, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    await response.body?.cancel().catch(() => undefined);
    if (response.status === 429 && target.provider !== "json") {
      const header = response.headers.get("retry-after");
      const seconds = Number(header);
      const delay = header === null ? undefined : Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
      throw new BillingDeliveryError("rate_limited", delay !== undefined && Number.isFinite(delay) ? Math.max(1000, delay) : undefined);
    }
    if (!response.ok) {
      throw new BillingDeliveryError(target.provider !== "json" && response.status >= 400 && response.status < 500
        ? "destination_rejected" : "delivery_unconfirmed");
    }
  } catch (error) {
    if (error instanceof BillingDeliveryError) throw error;
    throw new BillingDeliveryError("delivery_unconfirmed");
  }
}

export async function sendScheduledBillingWebhook(target: ReturnType<typeof billingWebhook>, projectRef: string,
  resource: ResourceForecast, threshold: number, claimIsActive: () => Promise<boolean>) {
  const send = () => sendBillingWebhook(target, projectRef, resource, threshold, false);
  try {
    await send();
  } catch (error) {
    if (!(error instanceof BillingDeliveryError) || error.reason !== "rate_limited") throw error;
    const delay = error.retryAfterMs ?? 1000;
    if (delay > 3000) throw error;
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (!await claimIsActive()) throw error;
    await send();
  }
}
