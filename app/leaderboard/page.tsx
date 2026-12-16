import { displayHandle } from "@/utils/ranks";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import BuilderAvatar from "@/components/BuilderAvatar";
import HunterBadge from "@/components/HunterBadge";
import { AnimatedCounter, StaggeredRow } from "@/components/ui/motion-primitives";
import { getLeaderboard } from "@/lib/data";
import { profileUrl } from "@/lib/systems";

export const metadata: Metadata = { title: "Leaderboard" };

export default async function LeaderboardPage() {
  const builders = await getLeaderboard();

  return (
    <main className="shell leaderboard-page">
      <Link className="back" href="/"><ArrowLeft size={16} /> Explore systems</Link>
      <h1 className="page-title">Hunter leaderboard</h1>
      <p>Builders ranked by the points they’ve earned for verified feedback.</p>
      {builders.length ? (
        <div className="panel leaderboard-panel">
          <table className="leaderboard">
            <caption className="sr-only">Top builders by loophole points</caption>
            <thead><tr>
              <th scope="col">Place</th><th scope="col">Builder</th><th scope="col">Hunter rank</th>
              <th scope="col">Points</th><th scope="col">Systems built</th><th scope="col">Verified loopholes</th>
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
                        {builder.username && <Link className="handle" href={profileUrl(builder.username)}>@{displayHandle(builder.username)}</Link>}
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
