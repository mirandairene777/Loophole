import { createClient } from "@/utils/supabase/server";
import { demos } from "./demo";
import type { System } from "./systems";

export const dayMs = 86_400_000;

export function contributionWindow(now = new Date()) {
  const end = new Date(now.toISOString().slice(0, 10));
  const start = new Date(end);
  start.setUTCFullYear(start.getUTCFullYear() - 1);
  if (start.getUTCMonth() !== end.getUTCMonth()) start.setUTCDate(0);
  start.setUTCDate(start.getUTCDate() + 1);
  return { start, end };
}

export async function getContributions(profileId: string, systems: System[], demo: boolean, own: boolean, start: Date, end: Date) {
  const counts: Record<string, number> = {};
  const from = start.toISOString();
  const until = new Date(end.getTime() + dayMs).toISOString();

  function add(createdAt: string) {
    const time = new Date(createdAt);
    if (!Number.isFinite(time.getTime())) return;
    const value = time.toISOString();
    if (value < from || value >= until) return;
    const day = value.slice(0, 10);
    counts[day] = (counts[day] ?? 0) + 1;
  }

  systems.forEach(({ created_at }) => add(created_at));
  if (demo) {
    demos.flatMap(({ feedback }) => feedback ?? []).filter(({ user_id }) => user_id === profileId)
      .forEach(({ created_at }) => add(created_at));
    return { counts, incomplete: false };
  }

  const client = await createClient();
  async function addActivity(table: "feedback" | "system_stars") {
    let offset = 0;
    for (;;) {
      // Systems has column-level grants, so explicitly project a readable column.
      let query = client.from(table).select("created_at,system:systems!inner(id)")
        .eq("user_id", profileId)
        .gte("created_at", from).lt("created_at", until)
        .order("created_at").order("id").range(offset, offset + 249);
      query = own
        ? query.or(`is_private.eq.false,user_id.eq.${profileId}`, { referencedTable: "system" })
        : query.eq("system.is_private", false);
      const { data, error } = await query.returns<{ created_at: string }[]>();
      if (error) {
        if (table === "system_stars" && ["PGRST205", "42P01"].includes(error.code)) return true;
        console.error(`Could not load builder contributions from ${table}.`, error);
        return false;
      }
      if (!data.length) return true;
      data.forEach(({ created_at }) => add(created_at));
      offset += data.length;
    }
  }

  const sources = await Promise.all([addActivity("feedback"), addActivity("system_stars")]);
  return { counts, incomplete: sources.some((complete) => !complete) };
}
