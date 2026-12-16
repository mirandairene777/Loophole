import { displayHandle } from "@/utils/ranks";
import type { Metadata } from "next";
import Link from "@/components/PendingLink";
import { ArrowLeft } from "lucide-react";
import BuilderAvatar from "@/components/BuilderAvatar";
import HunterBadge from "@/components/HunterBadge";
import { AnimatedCounter, StaggeredRow } from "@/components/ui/motion-primitives";
import { demos } from "@/lib/demo";
import { getLeaderboard } from "@/lib/data";
import { profileUrl } from "@/lib/systems";

export const metadata: Metadata = { title: "Leaderboard" };

export default async function LeaderboardPage() {
  const ranked = await getLeaderboard().catch(() => null);
  const builders = ranked?.length ? ranked : demos.flatMap(({creator}) => creator ? [{
    ...creator, systems_count: 1, verified_count: 1,
  }] : []).sort((a,b) => b.loophole_points - a.loophole_points);

  return (
    <main className="shell leaderboard-page">
      <Link className="back" href="/"><ArrowLeft size={16} /> Explore systems</Link>
      <h1 className="page-title">Top Bug Hunters</h1>
      <p>Builders ranked by the points they’ve earned for verified feedback.</p>
      {!(ranked?.length ?? 0) && <p className="notice">Sample standings · {ranked ? "Live rankings appear when builders join." : "Live rankings are currently unavailable."}</p>}
      {builders.length ? (
        <div className="panel leaderboard-panel">
          <table className="leaderboard">
            <caption className="sr-only">Top builders by loophole points</caption>
            <thead><tr>
              <th scope="col">Place</th><th scope="col">Builder</th><th scope="col">Hunter rank</th>
              <th scope="col">Points</th><th scope="col">Systems shared</th><th scope="col">Verified catches</th>
            </tr></thead>
            <tbody>
              {builders.map((builder, index) => (
                <StaggeredRow key={builder.id} index={index}>
                  <td>{index + 1}</td>
                  <th scope="row">
                    <div className="creator">
                      <BuilderAvatar profile={builder} size={34} />
                      <div>
                        <strong>{builder.full_name || displayHandle(builder.username)}</strong>
                        {(ranked?.length ?? 0) > 0 && builder.username && <Link prefetch={true} className="handle" href={profileUrl(builder.username)}>@{displayHandle(builder.username)}</Link>}
                      </div>
                    </div>
                  </th>
                  <td><HunterBadge points={builder.loophole_points} /></td>
                  <td className="score"><AnimatedCounter value={builder.loophole_points} /></td>
                  <td><AnimatedCounter value={builder.systems_count} /></td>
                  <td><AnimatedCounter value={builder.verified_count} /></td>
                </StaggeredRow>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="panel empty">The leaderboard will list builders when members join.</p>}
    </main>
  );
}
