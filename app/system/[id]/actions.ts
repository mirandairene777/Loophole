"use server";

import { revalidatePath } from "next/cache";
import { screenFeedback } from "@/lib/ai/gemini";
import { categories } from "@/lib/systems";
import { getViewer } from "@/lib/data";
import { createClient } from "@/utils/supabase/server";

export type FeedbackResult = { ok: boolean; message: string };

export async function submitFeedback(systemId: string, data: FormData): Promise<FeedbackResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, message: "Sign in to leave feedback." };
  if (systemId.startsWith("demo-")) return { ok: false, message: "Sample projects are read-only." };

  const category = categories.find((value) => value === data.get("category"));
  const content = String(data.get("content") ?? "").trim();
  if (!category || !content || content.length > 3000) {
    return { ok: false, message: "Choose a category and enter feedback of up to 3,000 characters." };
  }
  const verdict = await screenFeedback(content, viewer.user.id);
  if (verdict !== "allow") {
    const prompts = {
      spam: "Keep your feedback focused on this system.",
      gibberish: "Rewrite your feedback so the builder can understand it.",
      harassment: "Describe the system behavior without personal attacks.",
    };
    return { ok: false, message: prompts[verdict] };
  }
  const client = await createClient();
  const { error } = await client.from("feedback").insert({
    system_id: systemId, user_id: viewer.user.id, category, content,
  });
  if (error?.code === "PT429") {
    return { ok: false, message: "Wait 20 seconds between feedback comments, then try again." };
  }
  if (error) return { ok: false, message: "Could not save your feedback. Please try again." };
  revalidatePath("/system/" + systemId);
  revalidatePath("/");
  return { ok: true, message: "Feedback posted." };
}

export async function deleteFeedback(systemId: string, feedbackId: string) {
  if (!await getViewer()) return "Sign in to remove feedback.";

  const client = await createClient();
  const { data, error } = await client.from("feedback")
    .delete()
    .eq("system_id", systemId)
    .eq("id", feedbackId)
    .select("id")
    .maybeSingle();

  if (error) return "Could not remove this comment. Try again.";
  revalidatePath("/system/" + systemId);
  if (!data) return "Only the system creator can remove this comment.";
  revalidatePath("/");
  revalidatePath("/leaderboard");
  revalidatePath("/profile/[username]", "page");
  return "";
}

export async function verifyFeedback(systemId: string, feedbackId: string, _previous: string, _data: FormData) {
  if (!await getViewer()) return "Sign in to verify feedback.";
  const client = await createClient();
  const { data, error } = await client.rpc("verify_loophole", { feedback_id: feedbackId });
  if (error || !data) return "Could not verify this feedback. Refresh and try again.";
  revalidatePath("/system/" + systemId);
  revalidatePath("/", "layout");
  return "Verified.";
}
