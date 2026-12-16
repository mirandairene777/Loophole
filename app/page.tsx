import { Suspense } from "react";
import Loading from "./loading";
import Link from "@/components/PendingLink";
import { demos } from "@/lib/demo";
import RightRail from "@/components/RightRail";
import { getFeed, getLeaderboard, getViewer } from "@/lib/data";
import { getFollowingIds } from "@/lib/social";
import HomeWorkspace, { type FeedQuery } from "./HomeWorkspace";
import { redirect } from "next/navigation";

export default async function Home({ searchParams }: {
  searchParams: Promise<FeedQuery & { community?: string; workspace?: string; checkout?: string }>;
}) {
  const query = await searchParams;
  if (typeof query.workspace === "string" && /^[0-9a-f-]{36}$/i.test(query.workspace)) {
    const params = new URLSearchParams({ workspace: query.workspace });
    if (typeof query.checkout === "string") params.set("checkout", query.checkout);
    redirect(`/billing?${params}`);
  }
  return <Suspense fallback={<Loading />}><Feed query={query} /></Suspense>;
}

async function Highlights() {
  const builders = await getLeaderboard().catch(() => []);
  return <RightRail builders={builders.slice(0,5)} />;
}

async function Feed({query}:{query:FeedQuery}) {
  const viewerRequest = getViewer();
  const [systems, viewer, followingIds] = await Promise.all([
    getFeed().catch(() => []), viewerRequest,
    viewerRequest.then((viewer) => viewer?.profile ? getFollowingIds(viewer.profile.id) : []).catch(() => []),
  ]);
  return (
    <HomeWorkspace scan={<header className="feed-heading"><h1>System feed</h1><Link className="button" href="/scanner#pricing">Pro · $9/mo</Link></header>} key={JSON.stringify(query)} systems={[...systems.filter(item => !item.demo), ...demos]}
      viewer={viewer?.profile ?? null} signedIn={Boolean(viewer)} initialQuery={query} followingIds={followingIds}>
      <Suspense fallback={<Loading />}><Highlights /></Suspense>
    </HomeWorkspace>
  );
}
