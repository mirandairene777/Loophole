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
const { sendScheduledBillingWebhook } = await import("../src/lib/billing-webhook.ts");
const { calculateBurnTrajectory, spikeDemo } = await import("../src/lib/billing-predictor.ts");
hooks.deregister();

const slack = { provider: "slack", url: new URL("https://hooks.slack.com/services/T/B/token") };
const resource = calculateBurnTrajectory(spikeDemo()).resources[0];
const send = (target = slack, claimIsActive = async () => true) =>
  sendScheduledBillingWebhook(target, "fixture", resource, 80, claimIsActive);

test("retries a confirmed rate limit once", async (t) => {
  const statuses = [429, 200];
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: statuses.shift() }));
  await send();
  assert.equal(fetch.mock.callCount(), 2);
});

test("defers rate limits beyond the worker's retry budget", async (t) => {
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

test("does not retry after the worker loses its claim", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429 }));
  await assert.rejects(send(slack, async () => false), { reason: "rate_limited" });
  assert.equal(fetch.mock.callCount(), 1);
});
