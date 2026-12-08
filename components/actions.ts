"use server";

import { redirect } from "next/navigation";
import { isConfigured } from "@/utils/supabase/config";
import { createClient } from "@/utils/supabase/server";

export async function signOut(): Promise<string> {
  if (isConfigured) {
    try {
      const client = await createClient();
      const { error } = await client.auth.signOut({ scope: "global" });
      if (error) throw error;
    } catch {
      return "Could not confirm sign-out on all devices. Try again.";
    }
  }
  redirect("/");
}
