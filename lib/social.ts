import { cache } from "react";
import { createClient } from "@/utils/supabase/server";

export type FollowCounts = { followers: number; following: number };
export type FollowList = keyof FollowCounts;

function missingFollows(error: { code: string } | null) {
  return error?.code === "PGRST205" || error?.code === "42P01";
}

export const getFollowCounts = cache(async (profileId: string): Promise<FollowCounts> => {
  const client = await createClient();
  const [followers, following] = await Promise.all([
    client.from("follows").select("id", { count: "exact", head: true }).eq("following_id", profileId),
    client.from("follows").select("id", { count: "exact", head: true }).eq("follower_id", profileId),
  ]);
  for (const { error } of [followers, following]) {
    if (error && !missingFollows(error)) console.error("Could not load follow counts.", error);
  }
  return { followers: followers.count ?? 0, following: following.count ?? 0 };
});

export async function getFollowingIds(followerId: string): Promise<string[]> {
  const client = await createClient();
  const ids: string[] = [];
  let cursor: string | undefined;
  for (;;) {
    let query = client.from("follows").select("following_id").eq("follower_id", followerId)
      .order("following_id").limit(500);
    if (cursor) query = query.gt("following_id", cursor);
    const { data, error } = await query.returns<{ following_id: string }[]>();
    if (error) {
      if (!missingFollows(error)) console.error("Could not load followed builders.", error);
      return ids;
    }
    if (!data.length) return ids;
    ids.push(...data.map(({ following_id }) => following_id));
    cursor = ids.at(-1);
  }
}

export async function isFollowing(followerId: string, followingId: string) {
  const client = await createClient();
  const { data, error } = await client.from("follows").select("id")
    .eq("follower_id", followerId).eq("following_id", followingId).maybeSingle();
  if (error && !missingFollows(error)) console.error("Could not load follow status.", error);
  return Boolean(data);
}
