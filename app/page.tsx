import Scan from "./Scan";
import { price } from "@/lib/pro";
import RightRail from "@/components/RightRail";
import { getFeed, getLeaderboard, getViewer } from "@/lib/data";
import { getFollowingIds } from "@/lib/social";
import HomeWorkspace, { type FeedQuery } from "./HomeWorkspace";
import { redirect } from "next/navigation";

export default async function Home({ searchParams }: {
  searchParams: Promise<FeedQuery & { workspace?: string; checkout?: string }>;
}) {
  const query = await searchParams;
  if (typeof query.workspace === "string" && /^[0-9a-f-]{36}$/i.test(query.workspace)) {
    const params = new URLSearchParams({ workspace: query.workspace });
    if (typeof query.checkout === "string") params.set("checkout", query.checkout);
    redirect(`/billing?${params}`);
  }
  const viewerRequest = getViewer();
  const [systems, viewer, builders, followingIds] = await Promise.all([
    getFeed().catch(() => []), viewerRequest, getLeaderboard().catch(() => []),
    viewerRequest.then((viewer) => viewer?.profile ? getFollowingIds(viewer.profile.id) : []).catch(() => []),
  ]);
  return (
    <HomeWorkspace scan={<Scan user={viewer?.user.id} price={process.env.PADDLE_CHECKOUT_ENABLED === "true" ? price : undefined} />} key={JSON.stringify(query)} systems={systems}
      viewer={viewer?.profile ?? null} signedIn={Boolean(viewer)} initialQuery={query} followingIds={followingIds}>
      <RightRail builders={builders.slice(0, 5)} />
    </HomeWorkspace>
  );
}
