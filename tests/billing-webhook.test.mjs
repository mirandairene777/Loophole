import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Mirror Next's extensionless TypeScript imports when using Node's test runner.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith(".ts") && /^\.\.?\//.test(specifier) && !specifier.endsWith(".ts")) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});
const { sendBillingWebhook } = await import("../src/lib/billing-webhook.ts");
const { calculateBurnTrajectory, spikeDemo } = await import("../src/lib/billing-predictor.ts");
hooks.deregister();

const slack = { provider: "slack", url: new URL("https://hooks.slack.com/services/T/B/token") };
const resource = calculateBurnTrajectory(spikeDemo()).resources[0];
const send = (target = slack) => sendBillingWebhook(target, "fixture", resource, 80, true);

test("sends a Slack test alert", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
  await send();
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url.href, slack.url.href);
  assert.equal(options.method, "POST");
  assert.match(JSON.parse(options.body).text, /TEST.*Project fixture/);
});

test("reports rate limits without retrying a manual test", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    new Response(null, { status: 429, headers: { "Retry-After": "60" } }));
  await assert.rejects(send(), { reason: "rate_limited" });
  assert.equal(fetch.mock.callCount(), 1);
});

test("does not retry an ambiguous network failure", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("Connection closed"); });
  await assert.rejects(send(), { reason: "delivery_unconfirmed" });
  assert.equal(fetch.mock.callCount(), 1);
});

test("does not assume an arbitrary JSON endpoint rejected delivery", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429 }));
  await assert.rejects(send({ ...slack, provider: "json" }), { reason: "delivery_unconfirmed" });
  assert.equal(fetch.mock.callCount(), 1);
});

test("sends the billing.test event to JSON destinations", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  await send({ provider: "json", url: new URL("https://example.test/webhook") });
  assert.equal(fetch.mock.callCount(), 1);
  const [, options] = fetch.mock.calls[0].arguments;
  const payload = JSON.parse(options.body);
  assert.equal(payload.event, "billing.test");
  assert.equal(payload.projectRef, "fixture");
  assert.equal(payload.threshold, 80);
});
