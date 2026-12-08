"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/lib/ai";
import { getViewer } from "@/lib/data";
import { createClient } from "@/utils/supabase/server";

export async function saveSystemStar(systemId: string, starred: boolean) {
  if (!isUuid(systemId) || typeof starred !== "boolean") return "Invalid star request.";
  const viewer = await getViewer();
  if (!viewer) return "Sign in or continue as a guest to save this star.";

  const client = await createClient();
  const { error } = starred
    ? await client.from("system_stars").upsert(
      { system_id: systemId, user_id: viewer.user.id },
      { onConflict: "system_id,user_id", ignoreDuplicates: true },
    )
    : await client.from("system_stars").delete().eq("system_id", systemId).eq("user_id", viewer.user.id);
  if (error) {
    console.error("Could not save system star.", error);
    return "Could not save this star. Try again.";
  }
  refresh();
  return null;
}
