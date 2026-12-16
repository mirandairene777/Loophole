import "server-only";
import { createClient } from "@/utils/supabase/server";
import { createHmac } from "node:crypto";

export const price =
  process.env.NEXT_PUBLIC_PADDLE_ENV === "sandbox"
    ? process.env.PADDLE_INDIE_PRICE_ID
    : "pri_01m9g06wj76dt60mnvhhn2wynv";

export async function proAccount() {
  const client = await createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user || !price) return null;
  const { data } = await client
    .from("subscriptions")
    .select("subscription_id")
    .eq("user_id", user.id)
    .eq("price_id", price)
    .eq("status", "active")
    .gt("expires_at", new Date().toISOString())
    .limit(1)
    .maybeSingle();
  return data ? user.id : null;
}

export function ciKey(id: string) {
  return createHmac("sha256", process.env.PADDLE_WEBHOOK_SECRET!)
    .update("ci:" + id)
    .digest("hex");
}
