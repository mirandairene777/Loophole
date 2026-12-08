"use server";

import { revalidatePath } from "next/cache";
import { boundedText, isUuid } from "@/lib/ai";
import { avatarKey, parseAvatarPreset } from "@/lib/builder-avatar";
import { getViewer } from "@/lib/data";
import type { FollowList } from "@/lib/social";
import { httpsUrl, portfolioUrl, profileUrl, type Profile } from "@/lib/systems";
import { isConfigured } from "@/utils/supabase/config";
import { createClient } from "@/utils/supabase/server";

export async function changeFollow(profileId: string, follow: boolean): Promise<string | null> {
  const viewer = await getViewer();
  if (!viewer?.profile) return "Sign in to follow this builder.";
  if (!isUuid(profileId) || viewer.user.id === profileId || typeof follow !== "boolean") return "Invalid follow request.";
  const client = await createClient();
  const { error } = follow
    ? await client.from("follows").upsert({ follower_id: viewer.user.id, following_id: profileId },
      { onConflict: "follower_id,following_id", ignoreDuplicates: true })
    : await client.from("follows").delete().eq("follower_id", viewer.user.id).eq("following_id", profileId);
  if (error) {
    console.error("Could not update follow.", error);
    return "Could not update your follow. Try again.";
  }
  revalidatePath("/");
  revalidatePath("/profile/[username]", "page");
  return null;
}

export async function loadFollowList(profileId: string, direction: FollowList, cursor?: string):
  Promise<{ error: string } | { profiles: Profile[]; next?: string }> {
  if (!isConfigured || !isUuid(profileId) || (cursor !== undefined && !isUuid(cursor))
    || (direction !== "followers" && direction !== "following")) {
    return { error: "Could not load this list." };
  }
  const members = direction === "followers";
  const source = members ? "following_id" : "follower_id";
  const target = members ? "follower_id" : "following_id";
  const client = await createClient();
  let query = client.from("follows")
    .select(`${target},profile:profiles!follows_${target}_fkey(id,username,full_name,avatar_url,role_tag,loophole_points)`)
    .eq(source, profileId).order(target).limit(26);
  if (cursor) query = query.gt(target, cursor);
  const { data, error } = await query.returns<(Partial<Record<typeof target, string>> & { profile: Profile | null })[]>();
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") return { profiles: [] };
    console.error("Could not load follow list.", error);
    return { error: "Could not load this list. Try again." };
  }
  const page = data.slice(0, 25);
  return { profiles: page.flatMap(({ profile }) => profile ? [profile] : []), next: data.length > 25 ? page.at(-1)?.[target] : undefined };
}

export async function saveProfile(form: FormData): Promise<string | null> {
  const viewer = await getViewer();
  if (!viewer?.profile) return "Sign in to edit your profile.";
  const fullName = boundedText(form.get("full_name"), 100);
  const role = boundedText(form.get("role_tag"), 60);
  const bio = form.get("bio");
  const preset = parseAvatarPreset(form.get("avatar_preset"));
  const website = form.get("website_url");
  const websiteText = typeof website === "string" ? website.trim() : "";
  const url = portfolioUrl(websiteText);
  if (!fullName || !role || typeof bio !== "string" || bio.trim().length > 160) {
    return "Enter a name and role, and keep your bio within 160 characters.";
  }
  if (websiteText && (!url || websiteText.length > 300)) return "Enter a valid HTTPS website address.";
  if (websiteText && !("website_url" in viewer.profile)) return "Apply the profile website migration to save a portfolio link.";
  if (!preset) return "Choose an avatar icon and accent color.";
  const client = await createClient();
  const { data, error } = await client.from("profiles").update({
    full_name: fullName, role_tag: role, bio: bio.trim() || null,
    avatar_url: avatarKey(preset),
    ...("website_url" in viewer.profile && { website_url: url }),
  }).eq("id", viewer.user.id).select("id").maybeSingle();
  if (error || !data) {
    if (error) console.error("Could not save profile.", error);
    return "Could not save your profile. Try again.";
  }
  revalidatePath("/", "layout");
  return null;
}

export async function saveSystem(systemId: string, form: FormData): Promise<string | null> {
  const viewer = await getViewer();
  if (!viewer?.profile || !isUuid(systemId)) return "This system is unavailable.";
  const title = boundedText(form.get("title"), 100);
  const tagline = boundedText(form.get("tagline"), 180);
  const description = boundedText(form.get("description"), 6000);
  const rawUrl = form.get("live_demo_url");
  const url = typeof rawUrl === "string" ? rawUrl.trim() : "";
  const demoUrl = httpsUrl(url);
  if (!title || !tagline || !description || (url && !demoUrl)) {
    return "Enter a title, tagline, and description. Use HTTPS for the live URL.";
  }
  const client = await createClient();
  const { data, error } = await client.from("systems").update({
    title, tagline, description, live_demo_url: demoUrl, collab_open: form.has("collab_open"),
  }).eq("id", systemId).eq("user_id", viewer.user.id).select("id").maybeSingle();
  if (error || !data) {
    if (error) console.error("Could not update system.", error);
    return "Could not update this system.";
  }
  refreshSystemPages(systemId, viewer.profile.username);
  return null;
}

export async function deleteSystem(systemId: string): Promise<string | null> {
  const viewer = await getViewer();
  if (!viewer?.profile || !isUuid(systemId)) return "This system is unavailable.";
  const client = await createClient();
  const { error } = await client.from("systems").delete()
    .eq("id", systemId).eq("user_id", viewer.user.id);
  if (error) {
    console.error("Could not delete system.", error);
    return "Could not delete this system. Try again.";
  }
  refreshSystemPages(systemId, viewer.profile.username);
  return null;
}

function refreshSystemPages(systemId: string, username: string | null) {
  revalidatePath("/");
  revalidatePath("/system/" + systemId);
  if (username) revalidatePath(profileUrl(username));
}
