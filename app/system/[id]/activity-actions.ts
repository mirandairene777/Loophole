"use server";

import { revalidatePath } from "next/cache";
import { collabRoles } from "@/lib/collaboration";
import { getViewer } from "@/lib/data";
import { httpsUrl } from "@/lib/systems";
import { createClient } from "@/utils/supabase/server";

export async function setUpvote(systemId: string, feedbackId: string, voted: boolean) {
  const viewer = await getViewer();
  if (!viewer) return "Sign in to upvote feedback.";

  const client = await createClient();
  const { error } = voted
    ? await client.from("feedback_upvotes").insert({ feedback_id: feedbackId, user_id: viewer.user.id })
    : await client.from("feedback_upvotes").delete().eq("feedback_id", feedbackId).eq("user_id", viewer.user.id);

  if (error && !(voted && error.code === "23505")) return "Could not update your vote. Try again.";
  revalidatePath("/system/" + systemId);
  return "";
}

export async function sendCollabRequest(systemId: string, _previous: string, form: FormData) {
  const viewer = await getViewer();
  if (!viewer) return "Sign in to offer to collaborate.";
  const role = collabRoles.find((value) => value === form.get("role"));
  const message = String(form.get("message") ?? "").trim();
  const contact = String(form.get("contact") ?? "").trim();
  const url = httpsUrl(contact);
  if (!role || !message || message.length > 1000) return "Choose a role and write a pitch of up to 1,000 characters.";
  if (contact && (!url || url.length > 2048)) return "Enter a valid HTTPS contact link.";

  const client = await createClient();
  const { error } = await client.from("collab_requests").insert({
    system_id: systemId, sender_id: viewer.user.id, role_offered: role, message, contact_link: url,
  });
  if (error?.code === "23505") return "You already have an active offer for this system.";
  if (error?.code === "42501") return "This system is no longer accepting your collaboration offer.";
  if (error) return "Could not send your offer. Try again.";

  revalidatePath("/system/" + systemId);
  return "";
}

export async function decideCollabRequest(systemId: string, requestId: string, _previous: string, form: FormData) {
  const decision = form.get("decision");
  if (decision !== "accepted" && decision !== "declined") return "Choose Accept or Decline.";
  if (!await getViewer()) return "Sign in to respond to collaboration requests.";

  const client = await createClient();
  const { data, error } = await client.from("collab_requests")
    .update({ status: decision })
    .eq("system_id", systemId)
    .eq("id", requestId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error) return "Could not save your decision. Try again.";
  revalidatePath("/system/" + systemId);
  return data ? "" : "This request is no longer available to respond to.";
}
