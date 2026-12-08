import RightRail from "@/components/RightRail";
import { getFeed, getLeaderboard, getViewer } from "@/lib/data";
import { getFollowingIds } from "@/lib/social";
import HomeWorkspace, { type FeedQuery } from "./HomeWorkspace";

export default async function Home({ searchParams }: {
  searchParams: Promise<FeedQuery>;
}) {
  const viewerRequest = getViewer();
  const [query, systems, viewer, builders, followingIds] = await Promise.all([
    searchParams, getFeed(), viewerRequest, getLeaderboard(),
    viewerRequest.then((viewer) => viewer?.profile ? getFollowingIds(viewer.profile.id) : []),
  ]);
  return (
    <main className="max-w-[1600px] w-full mx-auto px-4 lg:px-6">
      <HomeWorkspace key={JSON.stringify(query)} systems={systems}
        viewer={viewer?.profile ?? null} signedIn={Boolean(viewer)} initialQuery={query} followingIds={followingIds}>
        <RightRail builders={builders.slice(0, 5)} />
      </HomeWorkspace>
    </main>
  );
}
