# Activate Pro

The existing live Loophole indie price is $9 per month. Customers will see the Indie name on Paddle receipts. The live price ID is already in `lib/pro.ts`.

1. In Paddle Live, add an HTTPS notification destination at `https://loophole-liard.vercel.app/api/paddle/webhook`. Subscribe to subscription.created, updated, activated, past_due, paused, resumed and canceled.
2. Store that destination’s signing secret as `PADDLE_WEBHOOK_SECRET` in Vercel Production. Rotating it also rotates CI keys. Never put it in a public variable or chat.
3. Check that the checkout domain is approved, the default payment link is set and `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` belongs to this live account. Set `NEXT_PUBLIC_PADDLE_ENV=production`. Keep `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY` server-only.
4. For a preview test, use sandbox credentials, a matching sandbox destination and `PADDLE_INDIE_PRICE_ID` for the sandbox price. Use a separate test database. Set `PADDLE_CHECKOUT_ENABLED=true` and rebuild. Complete sandbox checkout, refresh the signed-in homepage and confirm export and CI access. Cancel immediately in Paddle and confirm access ends.
5. Enable `PADDLE_CHECKOUT_ENABLED=true` in Production and redeploy once delivery is verified. Check the webhook response in Paddle’s notification log. Only active subscriptions with a future period end unlock Pro.

## Local regression tests

Use a local test server on port 3141 with the fixture settings at the top of `tests/paddle-local.mjs`. Run `node tests/paddle-local.mjs` against it. The fake database listens only on loopback.

For the checkout handoff test, copy `tests/checkout-fixture.tsx` to `app/checkout-fixture/page.tsx` locally, set `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN=test_fixture` before starting Next and run `node tests/scan-smoke.mjs` with `TEST_CHECKOUT=1`. Remove the temporary route before shipping. The test replaces Paddle.js and GitHub responses. Without that flag the smoke test exercises the guest flow at `SMOKE_URL`.
