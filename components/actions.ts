"use server";

import { redirect } from "next/navigation";
import { isConfigured } from "@/utils/supabase/config";
import { createClient } from "@/utils/supabase/server";

export async function signOut() {
  if (isConfigured) {
    const client = await createClient();
    await client.auth.signOut();
  }
  redirect("/");
}
