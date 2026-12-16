// Run a local Next server with the test variables below. Never use production credentials.
// NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3142 SUPABASE_SERVICE_ROLE_KEY=fixture
// NEXT_PUBLIC_PADDLE_ENV=sandbox PADDLE_INDIE_PRICE_ID=pri_fixture PADDLE_WEBHOOK_SECRET=fixture
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
const writes = [];
const db = createServer(async (req, res) => {
  if (req.url.startsWith("/rest/v1/subscriptions") && req.method === "GET") {
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify([{ user_id: "11111111-1111-1111-1111-111111111111" }]),
    );
  }
  if (req.url.startsWith("/rest/v1/subscriptions") && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    writes.push(JSON.parse(body));
  }
  res.end("[]");
});
db.listen(3142, "127.0.0.1");
try {
  async function send(price, status, offset = 0, secret = "fixture") {
    const ts = Math.floor(Date.now() / 1000) + offset;
    const body = JSON.stringify({
      event_type: "subscription.updated",
      occurred_at: new Date().toISOString(),
      data: {
        id: "sub_test",
        status,
        custom_data: { loophole_user: "11111111-1111-1111-1111-111111111111" },
        items: [{ price: { id: price } }],
        current_billing_period: { ends_at: "2030-01-01T00:00:00Z" },
      },
    });
    const mac = createHmac("sha256", secret)
      .update(ts + ":" + body)
      .digest("hex");
    const r = await fetch("http://127.0.0.1:3141/api/paddle/webhook", {
      method: "POST",
      headers: { "Paddle-Signature": "ts=" + ts + ";h1=" + mac },
      body,
    });
    return r.status;
  }
  assert.equal(await send("pri_fixture", "active", 0, "wrong"), 401);
  assert.equal(await send("pri_fixture", "active", -400), 401);
  assert.equal(await send("pri_fixture", "active"), 204);
  assert.equal(await send("pri_other", "active"), 204);
  assert.equal(await send("pri_fixture", "canceled"), 204);
  assert.deepEqual(
    writes.map((w) => w.status),
    ["active", "inactive", "canceled"],
  );
  const id = "11111111-1111-1111-1111-111111111111";
  const key =
    id +
    "." +
    createHmac("sha256", "fixture")
      .update("ci:" + id)
      .digest("hex");
  const ci = async (key, body) =>
    (
      await fetch("http://127.0.0.1:3141/api/pro", {
        method: "POST",
        headers: { authorization: "Bearer " + key },
        body,
      })
    ).status;
  const sql = "create table public.notes (id uuid, user_id uuid);";
  assert.equal(await ci(key + "x", sql), 403);
  assert.equal(await ci(key, sql), 422);
  assert.equal(
    await ci(key, sql + " alter table public.notes enable row level security;"),
    200,
  );
  console.log("Signed webhook tests passed");
} finally {
  db.close();
}
