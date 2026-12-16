import { Aperture } from "lucide-react";
import CliSetupModal, { CliTrigger } from "@/src/components/CliSetupModal";
import "./workbench.css";
import Scan from "./Scan";
import { price } from "@/lib/pro";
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
  const viewerRequest = getViewer();
  if (!query.community && !query.filter && !query.tech && !query.q && !query.sort) {
    const viewer = await viewerRequest;
    return <main className="work mx-auto max-w-5xl px-4">
      <nav aria-label="Main navigation">
        <a href="/" className="brand"><Aperture color="#10b981" />Loophole</a>
        <div><a href="#scan">RLS Scanner</a><a href="/billing">Free-Tier Speedometer</a>
          <CliTrigger trigger="CLI & CI" buttonClassName="cli" /><a href="#pricing">Pricing</a></div>
        <a className="action" href={viewer ? "/?community=1" : "/login"}>{viewer ? "Workspace" : "Sign in"}</a>
      </nav>
      <CliSetupModal />
      <Scan user={viewer?.user.id} price={process.env.PADDLE_CHECKOUT_ENABLED === "true" ? price : undefined} />
      <aside><a href="/?community=1">Community Audits ↗</a><a href="/leaderboard">Leaderboard ↗</a></aside>
    </main>;
  }
  const [systems, viewer, builders, followingIds] = await Promise.all([
    getFeed().catch(() => []), viewerRequest, getLeaderboard().catch(() => []),
    viewerRequest.then((viewer) => viewer?.profile ? getFollowingIds(viewer.profile.id) : []).catch(() => []),
  ]);
  return (
    <HomeWorkspace scan={<a href="/#scan">← Open RLS Scanner</a>} key={JSON.stringify(query)} systems={systems}
      viewer={viewer?.profile ?? null} signedIn={Boolean(viewer)} initialQuery={query} followingIds={followingIds}>
      <RightRail builders={builders.slice(0, 5)} />
    </HomeWorkspace>
  );
}
