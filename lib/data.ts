import { cache } from "react";
import { isConfigured } from "@/utils/supabase/config";
import { createClient } from "@/utils/supabase/server";
import { demos } from "./demo";
import { isReadinessScore, missingAuditProvenanceMigration, missingReadinessMigration } from "./readiness";
import { cleanHandle, loopholeCategories, type Profile, type System } from "./systems";
import type { CollabRequest, VoteSummary } from "./collaboration";
import { boundedText, isRecord, severities } from "./ai";

const profileFields = "id,username,full_name,role_tag,avatar_url,loophole_points";
const profileDetails = profileFields + ",bio,website_url";

export const getViewer = cache(async () => {
  if (!isConfigured) return null;
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user || user.is_anonymous) return null;
  const { data } = await client.from("profiles").select(profileFields).eq("id", user.id).maybeSingle<Profile>();
  return { user, profile: data };
});

const systemFields = "id,user_id,title,tagline,live_demo_url,thumbnail_url,tech_stack,feedback_needed,collab_open,created_at,sandbox_index_url,is_private,creator:profiles!systems_user_id_fkey(" + profileFields + ")";
const legacyFeedFields = systemFields + ",loopholes:feedback(count),comments:feedback(count),verified:feedback(content),checked:feedback(count)";
type FeedRow = System & {
  loopholes: { count: number }[];
  comments?: { count: number }[];
  audit?: { server_generated: boolean; readiness_score: number; verdict_summary: string | null; loopholes: unknown } | null;
  verified: { content: string }[];
  checked: { count: number }[];
  stars?: { count: number }[];
  my_star?: { id: string }[];
};

function withCardStats({ loopholes, comments, audit, verified, checked, stars, my_star, ...system }: FeedRow): System {
  const score = audit?.server_generated && audit.verdict_summary ? audit.readiness_score : null;
  const findings = audit?.server_generated && Array.isArray(audit.loopholes) ? audit.loopholes.filter(isRecord) : [];
  const auditTitle = severities.flatMap((severity) => findings
    .filter((finding) => finding.severity === severity)
    .map((finding) => boundedText(finding.title, 180))).find(Boolean);
  const humanTitle = verified[0]?.content.trim().split(/\r?\n/, 1)[0]?.slice(0, 180);
  return {
    ...system,
    description: system.description ?? "",
    loophole_count: loopholes[0]?.count ?? 0,
    comment_count: comments?.[0]?.count ?? 0,
    checked_loophole_count: checked[0]?.count ?? 0,
    readiness_score: isReadinessScore(score) ? score : null,
    finding_label: humanTitle ? "Verified catch" : String(findings.find(f => f.title === auditTitle)?.severity ?? "AI") + " · AI finding",
    top_finding: humanTitle || auditTitle || null,
    star_count: stars?.[0]?.count ?? 0,
    starred: Boolean(my_star?.length),
  };
}

async function selectSystemCards({ userId, starredBy, publicOnly }: {
  userId?: string; starredBy?: string; publicOnly: boolean;
}) {
  const [client, viewer] = await Promise.all([createClient(), getViewer()]);
  let withUpdated = Boolean(userId || starredBy);
  function load(auditVersion: "scored" | "architecture" | "none", withStars: boolean, offset: number) {
    const fields = legacyFeedFields
      + (userId ? ",description" : "")
      + (auditVersion === "scored" ? ",architecture_type,audit:ai_audits(server_generated,readiness_score,verdict_summary,loopholes)"
        : auditVersion === "architecture" ? ",architecture_type" : "")
      + (withStars ? ",stars:system_stars(count)" : "")
      + (starredBy ? ",bookmark:system_stars!inner()" : "")
      + (withUpdated ? ",updated_at" : "")
      + (withStars && viewer ? ",my_star:system_stars(id)" : "");
    let query = client.from("systems").select(fields)
      .in("loopholes.category", loopholeCategories)
      .in("verified.category", loopholeCategories)
      .eq("verified.is_verified", true)
      .in("checked.category", loopholeCategories)
      .eq("checked.is_verified", true)
      .order("created_at", { referencedTable: "verified", ascending: false })
      .order("id", { referencedTable: "verified", ascending: false })
      .limit(1, { referencedTable: "verified" })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });
    if (userId) query = query.eq("user_id", userId);
    if (starredBy) query = query.eq("bookmark.user_id", starredBy);
    if (publicOnly) query = query.eq("is_private", false);
    else if (starredBy) query = query.or(`is_private.eq.false,user_id.eq.${starredBy}`);
    if (withStars && viewer) query = query.eq("my_star.user_id", viewer.user.id);
    if (userId || starredBy) query = query.range(offset, offset + 199);
    return query.returns<FeedRow[]>();
  }

  let auditVersion: "scored" | "architecture" | "none" = "scored";
  let withStars = true;
  const rows: FeedRow[] = [];
  for (;;) {
    const result = await load(auditVersion, withStars, rows.length);
    const error = result.error;
    if (!error) {
      if ((!userId && !starredBy) || !result.data.length) return { data: [...rows, ...result.data], error: null };
      rows.push(...result.data);
      if (result.data.length < 200) return {data:rows,error:null};
      continue;
    }
    if (withStars && /system_stars/.test(error.message) && ["PGRST200", "PGRST205", "42P01"].includes(error.code)) {
      if (starredBy) return { data: [], error: null };
      withStars = false;
    } else if (withUpdated && error.code === "42703" && /updated_at/.test(error.message)) {
      withUpdated = false;
    } else if (auditVersion === "scored" && (missingAuditProvenanceMigration(error)
      || missingReadinessMigration(error) || (/ai_audits/.test(error.message) && ["PGRST200", "42P01"].includes(error.code)))) {
      auditVersion = "architecture";
    } else if (auditVersion === "architecture" && missingReadinessMigration(error)) {
      auditVersion = "none";
    } else {
      return result;
    }
  }
}

export async function getFeed() {
  if (!isConfigured) return demos;
  const { data, error } = await selectSystemCards({ publicOnly: true });
  if (error) throw new Error("Could not load systems.", { cause: error });
  return data.length ? data.map(withCardStats) : demos;
}

export async function getSystem(id: string) {
  const demo = demos.find((system) => system.id === id);
  if (demo) return demo;
  if (!isConfigured || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) return null;
  const client = await createClient();
  const detailFields = systemFields + ",description,feedback(id,user_id,category,content,is_verified,created_at,author:profiles!feedback_user_id_fkey(" + profileFields + "))";
  const load = (fields: string) => client.from("systems")
    .select(fields)
    .eq("id", id)
    .order("created_at", { referencedTable: "feedback", ascending: false })
    .order("id", { referencedTable: "feedback", ascending: false })
    .maybeSingle<System>();
  let result = await load(detailFields + ",architecture_type");
  if (result.error && missingReadinessMigration(result.error)) result = await load(detailFields);
  const { data, error } = result;
  if (error) throw new Error("Could not load this system.", { cause: error });
  return data;
}

export type LeaderboardEntry = Profile & {
  systems_count: number;
  verified_count: number;
};

export async function getLeaderboard() {
  if (!isConfigured) return [];
  const client = await createClient();
  const { data, error } = await client.rpc("get_leaderboard").returns<LeaderboardEntry[]>();
  // The leaderboard migration is optional at runtime: keep the page usable until it is applied.
  if (error) {
    if (error.code === "PGRST202" || error.code === "PGRST203" || error.code === "404") return [];
    throw new Error("Could not load the leaderboard.", { cause: error });
  }
  return Array.isArray(data) ? data : [];
}

export type AppNotificationType =
  | "new_loophole" | "loophole_verified" | "collab_request" | "collab_accepted";

export type AppNotification = {
  id: string;
  actor_name: string;
  type: AppNotificationType;
  message: string;
  link: string;
  is_read: boolean;
  created_at: string;
};

export async function getNotifications() {
  if (!isConfigured) return [];
  const viewer = await getViewer();
  if (!viewer) return [];
  const client = await createClient();
  const { data, error } = await client.from("notifications")
    .select("id,actor_name,type,message,link,is_read,created_at")
    .eq("user_id", viewer.user.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(12)
    .returns<AppNotification[]>();
  if (error) {
    // Notifications should never take the whole site down before this migration is applied.
    if (!["PGRST205", "42P01", "42703", "PGRST204"].includes(error.code)) {
      console.error("Could not load notifications.", error);
    }
    return [];
  }
  return data;
}

export async function getBuilder(username: string) {
  username = username.replace(/^@/, "");
  if (isConfigured) {
    const client = await createClient();
    const handle = cleanHandle(username);
    const query = client.from("profiles").select(profileDetails);
    // Only interpolate signup-safe characters into the PostgREST filter.
    const lookup = /^[a-z0-9_]{1,24}$/i.test(handle)
      ? query.or("username.eq." + handle + ",username.like." + handle.replaceAll("_", "\\_") + "\\_" + "_".repeat(32))
      : query.eq("username", username);
    const { data, error } = await lookup.order("username").returns<Profile[]>();
    if (error) throw new Error("Could not load this builder.", { cause: error });
    const matches = data.filter(p => p.username && cleanHandle(p.username) === handle);
    const profile = matches.find(p => p.username === username) ?? matches.find(p => p.username === handle) ?? matches[0];
    if (profile) return { profile, demo: false, canonical: matches.length === 1 ? handle : profile.username! };
  }
  const demo = demos.find(({ creator }) => creator?.username === username)?.creator;
  return demo ? { profile: demo, demo: true } : null;
}

export async function getBuilderSystems(builder: { profile: Profile; demo: boolean }, viewerId?: string) {
  const id = builder.profile.id;
  if (builder.demo) return demos.filter(({ user_id }) => user_id === id);
  const { data, error } = await selectSystemCards({ userId: id, publicOnly: viewerId !== id });
  if (error) throw new Error("Could not load this builder's systems.", { cause: error });
  return data.map(withCardStats);
}

export async function getBuilderStarredSystems(builder: { profile: Profile; demo: boolean }, viewerId?: string) {
  if (builder.demo) return [];
  const { data, error } = await selectSystemCards({ starredBy: builder.profile.id, publicOnly: viewerId !== builder.profile.id });
  if (error) throw new Error("Could not load this builder’s starred systems.", { cause: error });
  return data.map(withCardStats);
}

export type BuilderLoophole = {
  id: string; category: string; content: string; is_verified: boolean; created_at: string;
  system: { id: string; title: string };
};

export async function getBuilderReviews(builder: { profile: Profile; demo: boolean }): Promise<BuilderLoophole[]> {
  const id = builder.profile.id;
  if (builder.demo) {
    return demos.flatMap((system) => (system.feedback ?? [])
      .filter((item) => item.user_id === id && system.user_id !== id)
      .map((item) => ({ ...item, system: { id: system.id, title: system.title } })));
  }
  const client = await createClient();
  const rows: BuilderLoophole[] = [];
  for (;;) {
    const { data, error } = await client.from("feedback")
    .select("id,category,content,is_verified,created_at,system:systems!inner(id,title)")
    .eq("user_id", id)
    .eq("system.is_private", false)
    .neq("system.user_id", id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(rows.length, rows.length + 199)
    .returns<BuilderLoophole[]>();
    if (error) throw new Error("Could not load this builder’s loopholes.", { cause: error });
    if (!data.length) return rows;
    rows.push(...data);
    if (data.length < 200) return rows;
  }
}

type VoteRow = { id: string; upvotes: { count: number }[]; my_vote?: { user_id: string }[] };

export async function getSystemActivity(systemId: string, viewerId: string | undefined, owner: boolean) {
  const client = await createClient();
  const fields = "id,upvotes:feedback_upvotes(count)";
  let voteQuery = client.from("feedback")
    .select(viewerId ? fields + ",my_vote:feedback_upvotes(user_id)" : fields)
    .eq("system_id", systemId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (viewerId) voteQuery = voteQuery.eq("my_vote.user_id", viewerId);

  let requests = client.from("collab_requests").select("id,sender_id,role_offered,message,contact_link,status,created_at,sender:profiles!collab_requests_sender_id_fkey(" + profileFields + ")")
    .eq("system_id", systemId).order("created_at", { ascending: false }).order("id", { ascending: false });
  if (viewerId && !owner) requests = requests.eq("sender_id", viewerId);

  const [votes, offers] = await Promise.all([
    voteQuery.returns<VoteRow[]>(),
    viewerId ? requests.returns<CollabRequest[]>() : null,
  ]);
  const missingMigration = (error: { code: string } | null | undefined) =>
    error?.code === "PGRST200" || error?.code === "PGRST205" || error?.code === "42P01";
  if (missingMigration(votes.error) || missingMigration(offers?.error)) return null;
  if (votes.error) throw new Error("Could not load upvotes.", { cause: votes.error });
  if (offers?.error) throw new Error("Could not load collaboration requests.", { cause: offers.error });

  const visibleRequests = offers?.data ?? [];
  return {
    votes: new Map<string, VoteSummary>(votes.data.map((row) => [
      row.id, { count: row.upvotes[0]?.count ?? 0, voted: Boolean(row.my_vote?.length) },
    ])),
    requests: visibleRequests,
    ownRequest: owner ? undefined : visibleRequests.find(({ status }) => status !== "declined") ?? visibleRequests[0],
  };
}
