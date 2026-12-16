import Link from "next/link";
import { Activity, Bug, GraduationCap, Handshake, Rss, ShieldCheck, Star, Terminal, Trophy, UserRound, UsersRound } from "lucide-react";
import CliSetupModal, { CliTrigger } from "@/src/components/CliSetupModal";

export const feedCategories = [
  { id: "all", label: "All", icon: Rss },
  { id: "loophole", label: "Needs Audit", icon: Bug },
  { id: "collab", label: "Collab Open", icon: Handshake },
  { id: "thesis", label: "Defense Prep", icon: GraduationCap },
  { id: "following", label: "Following", icon: UsersRound },
] as const;
export const feedStacks = ["Next.js", "Supabase", "Unity", "Python", "Laravel", "React", "PHP"];

export function stackLabel(tag: string) {
  return tag.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const tools = [
  { href: "/?community=1", label: "Feed", icon: Rss },
  { href: "/audit", label: "Policy & Schema Audit", icon: ShieldCheck },
  { href: "/billing", label: "Free-Tier Speedometer", icon: Activity },
] as const;

type ActiveTool = (typeof tools)[number]["href"];

function ToolLinks({ active }: { active: ActiveTool }) {
  return <>
    {tools.map(({ href, label, icon: Icon }) => (
      <Link key={href} href={href} className={"rail-link" + (active === href ? " is-active" : "")} aria-current={active === href ? "page" : undefined}>
        <Icon size={15} aria-hidden="true" /><span>{label}</span>
      </Link>
    ))}
    <CliTrigger buttonClassName="rail-link rail-tool-button" trigger={<><Terminal size={15} aria-hidden="true" /><span>CLI &amp; CI Gate</span></>} />
  </>;
}

function FeedLinks({ mySystems }: { mySystems: string }) {
  return <><nav className="rail-nav" aria-label="Feed categories">
    {feedCategories.map(({ id, label, icon: Icon }) => (
      <Link key={id} className="rail-link" href={id === "all" ? "/?community=1" : `/?filter=${id}`} prefetch={false}>
        <Icon size={15} aria-hidden="true" /><span>{label}</span>
      </Link>
    ))}
    <div className="rail-divider" />
    <Link className="rail-link" href="/leaderboard" prefetch={false}><Trophy size={15} aria-hidden="true" /><span>Leaderboard</span></Link>
    <Link className="rail-link" href={mySystems} prefetch={false}><UserRound size={15} aria-hidden="true" /><span>My Systems</span></Link>
    <Link className="rail-link" href="/?filter=starred" prefetch={false}><Star size={15} fill="currentColor" aria-hidden="true" /><span>Starred</span></Link>
  </nav>
    <div className="rail-tech">
      <h2 className="rail-section-title">Filter by stack</h2>
      <div className="rail-tags">
        {feedStacks.map((tag) => <Link key={tag} className="rail-tag" href={`/?tech=${encodeURIComponent(tag)}`}>#{stackLabel(tag)}</Link>)}
      </div>
    </div>
  </>;
}

export default function AppShell({ active, sidebar, rightRail, mySystems = "/login", children }: {
  active: ActiveTool;
  sidebar?: React.ReactNode;
  rightRail?: React.ReactNode;
  mySystems?: string;
  children: React.ReactNode;
}) {
  return <main className="mx-auto w-full max-w-[1600px] px-4 lg:px-6">
    <nav className="mobile-tools" aria-label="Tools"><ToolLinks active={active} /></nav>
    <div className={rightRail ? "home-layout" : "home-layout tool-layout"}>
      <aside className="left-rail w-64" aria-label="Navigation">
        <div>
          <h2 className="rail-section-title">Tools</h2>
          <nav className="rail-nav" aria-label="Tools"><ToolLinks active={active} /></nav>
        </div>
        <div>
          <h2 className="rail-section-title">Categories</h2>
          {sidebar ?? <FeedLinks mySystems={mySystems} />}
        </div>
      </aside>
      {children}
      {rightRail && <aside className="right-rail w-80" aria-label="Community highlights">{rightRail}</aside>}
    </div>
    <CliSetupModal />
  </main>;
}
