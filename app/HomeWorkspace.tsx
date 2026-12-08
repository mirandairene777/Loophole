"use client";

import { useEffect, useOptimistic, useState } from "react";
import Link from "next/link";
import {
  Bug, GraduationCap, Handshake, Rss, Star, Trophy, UserRound, UsersRound,
} from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import QuickComposer from "@/components/QuickComposer";
import SystemCard from "@/components/SystemCard";
import { useDemoStars } from "@/components/StarButton";
import { GlowingSystemCard, MotionButton, SlidingFilterTabs } from "@/components/ui/motion-primitives";
import { usePrefersReducedMotion } from "@/components/ui/use-prefers-reduced-motion";
import { loginUrl } from "@/lib/navigation";
import {
  featuredTech, isLoophole, profileUrl, type Profile, type System,
} from "@/lib/systems";

export type FeedQuery = {
  filter?: string | string[];
  q?: string | string[];
  tech?: string | string[];
  sort?: string | string[];
};

const categories = [
  { id: "all", label: "All", icon: Rss },
  { id: "loophole", label: "Needs Audit", icon: Bug },
  { id: "collab", label: "Collab Open", icon: Handshake },
  { id: "thesis", label: "Defense Prep", icon: GraduationCap },
  { id: "following", label: "Following", icon: UsersRound },
] as const;

const railTech = ["Next.js", "Supabase", "Unity", "Python", "Laravel", "React", "PHP"];
const allTech = [...new Set([...featuredTech, ...railTech])];
const sorts = [
  { id: "newest", label: "Newest" },
  { id: "stars", label: "Most Starred" },
  { id: "help", label: "Needs Help Most" },
] as const;
type Sort = typeof sorts[number]["id"];
const empty: Filters = { filter: "all", q: "", tech: [], sort: "newest" };

function readQuery(query: FeedQuery) {
  return {
    filter: query.filter === "starred" ? "starred" : categories.find((category) => category.id === query.filter)?.id ?? "all",
    q: typeof query.q === "string" ? query.q.slice(0, 100) : "",
    tech: allTech.filter((tag) => [query.tech].flat().includes(tag)),
    sort: sorts.find(({ id }) => id === query.sort)?.id ?? "newest",
  };
}

type Filters = { filter: string; q: string; tech: string[]; sort: Sort };

function feedUrl(filters: Filters) {
  const params = new URLSearchParams();
  if (filters.filter !== "all") params.set("filter", filters.filter);
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  filters.tech.forEach((tag) => params.append("tech", tag));
  return params.size ? "/?" + params.toString() : "/";
}

function tagSlug(tag: string) {
  return tag.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export default function HomeWorkspace({ systems, viewer, signedIn, initialQuery, followingIds, children }: {
  systems: System[];
  viewer: Profile | null;
  signedIn: boolean;
  initialQuery: FeedQuery;
  followingIds: string[];
  children: React.ReactNode;
}) {
  const [filters, setFilters] = useState<Filters>(() => readQuery(initialQuery));
  const [starError, setStarError] = useState("");
  const demoStars = useDemoStars();
  const [optimisticStars, setOptimisticStar] = useOptimistic(
    new Map<string, boolean>(),
    (current, { id, starred }: { id: string; starred: boolean }) => new Map(current).set(id, starred),
  );
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    function restore() {
      const url = new URL(window.location.href);
      setFilters(readQuery({
        filter: url.searchParams.get("filter") ?? undefined,
        q: url.searchParams.get("q") ?? undefined,
        tech: url.searchParams.getAll("tech"),
        sort: url.searchParams.get("sort") ?? undefined,
      }));
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  function apply(next: Filters, replace = false) {
    setFilters(next);
    const url = feedUrl(next);
    if (url === window.location.pathname + window.location.search) return;
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }

  const term = filters.q.trim().toLowerCase();
  const followedBuilders = new Set(followingIds);
  const scoped = systems.filter((system) => {
    if (term) {
      const haystack = [
        system.title,
        system.tagline,
        ...system.tech_stack,
        ...system.feedback_needed,
        system.creator?.full_name ?? "",
        system.creator?.username ?? "",
      ].join(" ").toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    const tags = system.tech_stack.map((tag) => tag.trim().toLowerCase());
    return filters.tech.every((tag) => tags.includes(tag.toLowerCase()));
  });

  function matchesFilter(system: System, filter: string) {
    if (filter === "following") return followedBuilders.has(system.user_id);
    if (filter === "starred") return isStarred(system);
    if (filter === "loophole") return system.feedback_needed.some(isLoophole);
    if (filter === "collab") return system.collab_open;
    if (filter === "thesis") return system.feedback_needed.includes("Thesis Defense Prep");
    return true;
  }

  function isStarred(system: System) {
    return system.demo ? demoStars.includes(system.id) : optimisticStars.get(system.id) ?? Boolean(system.starred);
  }

  function starCount(system: System) {
    return Math.max(0, (system.star_count ?? 0) + Number(isStarred(system)) - Number(Boolean(system.starred)));
  }

  function checkedCount(system: System) {
    return system.checked_loophole_count ?? system.feedback?.filter(
      ({ is_verified, category }) => is_verified && isLoophole(category),
    ).length ?? 0;
  }

  const visible = scoped.filter((system) => matchesFilter(system, filters.filter)).sort((a, b) => {
    if (filters.sort === "stars") {
      const difference = starCount(b) - starCount(a);
      if (difference) return difference;
    }
    if (filters.sort === "help") {
      const difference = (a.readiness_score ?? 0) - (b.readiness_score ?? 0)
        || checkedCount(a) - checkedCount(b);
      if (difference) return difference;
    }
    return Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id);
  });
  const counts = Object.fromEntries(categories.map(({ id }) =>
    [id, scoped.filter((system) => matchesFilter(system, id)).length])) as Record<string, number>;
  const starredCount = systems.filter(isStarred).length;
  const stackCounts = new Map<string, number>();
  for (const system of systems) {
    for (const tag of new Set(system.tech_stack.map((value) => value.trim().toLowerCase()))) {
      stackCounts.set(tag, (stackCounts.get(tag) ?? 0) + 1);
    }
  }
  const mySystems = viewer?.username ? profileUrl(viewer.username) + "?tab=systems#your-systems" : signedIn ? "/post" : "/login";
  const starredFilters = { ...filters, filter: "starred" };
  const starredLink = {
    href: feedUrl(starredFilters),
    prefetch: false,
    "aria-current": filters.filter === "starred" ? "page" as const : undefined,
  };

  return (
    <div className="home-layout">
      <aside className="left-rail w-64" aria-label="Feed navigation">
        <nav className="rail-nav">
          <LayoutGroup id="rail-nav">
            {categories.map(({ id, label, icon: Icon }) => {
              const active = filters.filter === id;
              return (
                <Link key={id} href={feedUrl({ ...filters, filter: id })} prefetch={false}
                  className={"rail-link" + (active ? " is-active" : "")}
                  aria-current={active ? "page" : undefined}
                  onNavigate={(event) => { event.preventDefault(); apply({ ...filters, filter: id }); }}>
                  {active && <motion.span className="rail-indicator" layoutId="rail-active-indicator"
                    transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 430, damping: 36 }}
                    aria-hidden="true" />}
                  <Icon size={15} aria-hidden="true" />
                  <span>{label}</span>
                  <span className="rail-count mono">{counts[id] ?? 0}</span>
                </Link>
              );
            })}
          </LayoutGroup>
          <div className="rail-divider" />
          <Link className="rail-link" href="/leaderboard" prefetch={false}>
            <Trophy size={15} aria-hidden="true" /><span>Leaderboard</span>
          </Link>
          <Link className="rail-link" href={mySystems} prefetch={false}>
            <UserRound size={15} aria-hidden="true" /><span>My Systems</span>
          </Link>
          <Link {...starredLink} className={"rail-link" + (filters.filter === "starred" ? " is-active" : "")}
            onNavigate={(event) => { event.preventDefault(); apply(starredFilters); }}>
            <Star size={15} fill="currentColor" aria-hidden="true" /><span>Starred</span>
            <span className="rail-count mono">{starredCount}</span>
          </Link>
        </nav>

        <div className="rail-tech">
          <h2 className="rail-section-title">Filter by stack</h2>
          <div className="rail-tags">
            {railTech.map((tag) => {
              const active = filters.tech.includes(tag);
              return (
                <MotionButton key={tag} type="button" className={"rail-tag" + (active ? " is-active" : "")}
                  aria-pressed={active}
                  onClick={() => apply({
                    ...filters,
                    tech: active ? filters.tech.filter((value) => value !== tag) : [...filters.tech, tag],
                  })}>
                  #{tagSlug(tag)} · {stackCounts.get(tag.toLowerCase()) ?? 0}
                </MotionButton>
              );
            })}
          </div>
        </div>
      </aside>

      <section className="center-feed flex-1 max-w-3xl" aria-label="Systems feed">
        <QuickComposer profile={viewer} signedIn={signedIn} />

        <div className="feed-tabs-row">
          <SlidingFilterTabs active={filters.filter} onChange={(filter) => apply({ ...filters, filter })}
            tabs={categories.map(({ id, label, icon: Icon }) => ({
              id, label, href: feedUrl({ ...filters, filter: id }),
              icon: <Icon size={15} aria-hidden="true" />,
            }))} />
          <Link {...starredLink} className="rail-tag mobile-starred"
            onNavigate={(event) => { event.preventDefault(); apply(starredFilters); }}>
            <Star size={13} fill="currentColor" aria-hidden="true" /> Starred
          </Link>
          <select className="feed-sort" aria-label="Sort systems" value={filters.sort}
            onChange={(event) => {
              const sort = sorts.find(({ id }) => id === event.target.value);
              if (sort) apply({ ...filters, sort: sort.id });
            }}>
            {sorts.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>

        {filters.q.trim() && (
          <div className="search-note" role="status">
            <span>Results for <strong className="mono">&ldquo;{filters.q.trim()}&rdquo;</strong></span>
            <button type="button" onClick={() => apply({ ...filters, q: "" })}>Clear search</button>
          </div>
        )}

        <div className="mobile-tech" role="group" aria-label="Filter by tech stack">
          {railTech.map((tag) => {
            const active = filters.tech.includes(tag);
            return (
              <MotionButton key={tag} type="button" className={"rail-tag" + (active ? " is-active" : "")}
                aria-pressed={active}
                onClick={() => apply({
                  ...filters,
                  tech: active ? filters.tech.filter((value) => value !== tag) : [...filters.tech, tag],
                })}>
                #{tagSlug(tag)} · {stackCounts.get(tag.toLowerCase()) ?? 0}
              </MotionButton>
            );
          })}
        </div>

        <div className="feed">
          {starError && <p className="star-error" role="alert">{starError}</p>}
          <p className="sr-only" role="status">{visible.length} matching systems</p>
          {visible.length
            ? visible.map((system, index) => (
              <GlowingSystemCard key={system.id} index={index}>
                <SystemCard system={system} priority={index < 2} signedIn={signedIn}
                  onOptimisticStar={(id, starred) => { setStarError(""); setOptimisticStar({ id, starred }); }}
                  onStarError={setStarError} />
              </GlowingSystemCard>
            ))
            : (
              <div className="panel empty">
                {filters.filter === "following" && !followedBuilders.size ? (
                  <>
                    <strong>{signedIn ? "You aren’t following any builders yet." : "Sign in to see your Following feed."}</strong>
                    <p>Posts from builders you follow will appear here.</p>
                    {signedIn
                      ? <MotionButton type="button" className="button" onClick={() => apply(empty)}>Explore systems</MotionButton>
                      : <Link className="button" href={loginUrl("/?filter=following")}>Sign in</Link>}
                  </>
                ) : (
                  <>
                    <strong>{filters.filter === "starred" && !starredCount ? "No starred systems yet." : "No systems match this view."}</strong>
                    <p>{filters.filter === "starred" && !starredCount ? "Star a system in the feed to save it here." : "Try a different stack or clear the filters."}</p>
                    <MotionButton type="button" className="button" onClick={() => apply(empty)}>Clear filters</MotionButton>
                  </>
                )}
              </div>
            )}
        </div>
      </section>

      <aside className="right-rail w-80" aria-label="Community highlights">{children}</aside>
    </div>
  );
}
