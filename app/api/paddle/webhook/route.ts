import { createHmac, timingSafeEqual } from "node:crypto";
import { createServiceClient } from "@/utils/supabase/admin";
import { price } from "@/lib/pro";

export async function POST(req: Request) {
  const secret = process.env.PADDLE_WEBHOOK_SECRET;
  const db = createServiceClient();
  if (!db || !secret || !price) return new Response(null, { status: 503 });
  const parts = new URLSearchParams(
    req.headers.get("paddle-signature")?.replaceAll(";", "&"),
  );
  const ts = parts.get("ts");
  const body = await req.text();
  const hash = createHmac("sha256", secret)
    .update(ts + ":" + body)
    .digest();
  if (
    !ts ||
    !/^\d+$/.test(ts) ||
    Math.abs(Date.now() / 1000 - Number(ts)) > 300 ||
    !parts
      .getAll("h1")
      .some(
        (h) =>
          /^[a-f0-9]{64}$/i.test(h) &&
          timingSafeEqual(hash, Buffer.from(h, "hex")),
      )
  )
    return new Response(null, { status: 401 });

  const { event_type, occurred_at, data } = JSON.parse(body);
  if (!event_type?.startsWith("subscription."))
    return new Response(null, { status: 204 });
  const user = data.custom_data?.loophole_user;
  if (!user || !/^[0-9a-f-]{36}$/i.test(user))
    return new Response(null, { status: 204 });
  const eligible = data.items.some(
    (item: { price: { id: string } }) => item.price.id === price,
  );
  const { error } = await db.from("subscriptions").upsert({
    subscription_id: data.id,
    user_id: user,
    occurred_at,
    price_id: price,
    status: eligible ? data.status : "inactive",
    expires_at: data.current_billing_period?.ends_at ?? null,
  });
  return new Response(null, { status: error ? 500 : 204 });
}
