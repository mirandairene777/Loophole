import Link from "next/link";
import { ArrowUpRight, Terminal, Trophy } from "lucide-react";
import CliSetupModal from "@/src/components/CliSetupModal";
import BuilderAvatar from "./BuilderAvatar";
import HunterBadge from "./HunterBadge";
import { MotionLink } from "./ui/motion-primitives";
import type { LeaderboardEntry } from "@/lib/data";
import { profileUrl } from "@/lib/systems";

const steps = [
  { title: "Post your build ZIP or live URL", copy: "Share what you are presenting." },
  { title: "AI Stress-Tester finds real edge cases", copy: "Get a readiness score and findings." },
  { title: "Peers find loopholes, earn rank & points", copy: "Verified catches add 10 pts." },
];

export default function RightRail({ builders }: { builders: LeaderboardEntry[] }) {
  return (
    <>
      <section className="rail-card" aria-labelledby="hunters-heading">
        <header className="rail-card-head">
          <h2 id="hunters-heading"><Trophy size={14} aria-hidden="true" />Top Bug Hunters</h2>
          <Link href="/leaderboard" className="rail-more" aria-label="View full leaderboard">
            <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </header>
        {builders.length ? (
          <ol className="hunter-list">
            {builders.map((builder, index) => (
              <li key={builder.id}>
                <span className="hunter-place">{index + 1}</span>
                <BuilderAvatar profile={builder} size={26} />
                <div className="hunter-name">
                  {builder.username
                    ? <Link href={profileUrl(builder.username)}>@{builder.username}</Link>
                    : <span>{builder.full_name || "Member"}</span>}
                  <HunterBadge points={builder.loophole_points} />
                </div>
                <span className="hunter-points mono">{builder.loophole_points} <span>pts</span></span>
              </li>
            ))}
          </ol>
        ) : <p className="rail-empty">No ranked hunters yet. Be the first to land a verified loophole.</p>}
        <MotionLink className="rail-cta" href="/leaderboard">View full leaderboard <ArrowUpRight size={13} /></MotionLink>
      </section>

      <section className="rail-card" aria-labelledby="how-heading">
        <header className="rail-card-head">
          <h2 id="how-heading">How Loophole Works</h2>
        </header>
        <ol className="how-list">
          {steps.map(({ title, copy }, index) => (
            <li key={title}>
              <span className="how-step mono">{index + 1}</span>
              <div><strong>{title}</strong><p>{copy}</p></div>
            </li>
          ))}
        </ol>
        <MotionLink className="rail-cta" href="/post">Share a system <ArrowUpRight size={13} /></MotionLink>
      </section>
      <section className="rail-card" aria-labelledby="local-cli-heading">
        <header className="rail-card-head"><h2 id="local-cli-heading"><Terminal size={14} aria-hidden="true" />Local CLI Tool</h2></header>
        <p className="rail-empty">Check SQL migrations locally or block RLS regressions in CI.</p>
        <CliSetupModal buttonClassName="rail-cta" trigger={<>CLI &amp; CI setup <ArrowUpRight size={13} aria-hidden="true" /></>} />
      </section>
    </>
  );
}
