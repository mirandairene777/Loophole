"use client";

import { useState } from "react";
import Link from "next/link";
import { Bug, FolderGit2, Plus, Star } from "lucide-react";
import StarButton from "@/components/StarButton";
import { staticArchitecture } from "@/lib/readiness";
import { isLoophole, type System } from "@/lib/systems";
import { timeAgo } from "@/lib/time";
import { SystemManagement } from "./ProfileControls";

const techColors: Record<string, string> = {
  typescript: "#3178c6", javascript: "#f1e05a", python: "#3572a5", php: "#777bb4",
  react: "#61dafb", "next.js": "#a6aab2", supabase: "#3ecf8e", laravel: "#ff2d20",
  unity: "#a4a4a4", postgresql: "#336791", rust: "#dea584", go: "#00add8",
  java: "#b07219", "c#": "#178600", html: "#e34c26", css: "#663399",
};

function primaryTech(system: System) {
  return system.tech_stack.find((tag) => ["typescript", "javascript", "python", "php", "rust", "go", "java", "c#"]
    .includes(tag.trim().toLowerCase())) ?? system.tech_stack[0];
}

function SystemFacts({ system, showStars }: { system: System; showStars?: boolean }) {
  const tech = primaryTech(system);
  const loopholes = system.loophole_count ?? system.feedback?.filter(({ category }) => isLoophole(category)).length ?? 0;
  return (
    <div className="builder-system-facts">
      {tech && <span><i style={{ backgroundColor: techColors[tech.trim().toLowerCase()] ?? "#8b949e" }} />{tech}</span>}
      {showStars && <span title="Stars"><Star size={14} aria-hidden="true" />{system.star_count ?? 0}<span className="sr-only"> stars</span></span>}
      <span title="Loopholes"><Bug size={14} aria-hidden="true" />{loopholes}<span className="sr-only"> loopholes</span></span>
      {!showStars && <time dateTime={system.updated_at ?? system.created_at} suppressHydrationWarning>
        {system.updated_at ? "Updated" : "Posted"} {timeAgo(system.updated_at ?? system.created_at)}
      </time>}
    </div>
  );
}

function SystemTitle({ system }: { system: System }) {
  return (
    <div className="builder-system-title">
      <h3><Link href={"/system/" + system.id}>{system.title}</Link></h3>
      <span className="chip">{system.is_private ? "Private" : "Public"}</span>
      {system.collab_open && <span className="chip collab">Collab Open</span>}
      {system.architecture_type === staticArchitecture && <span className="chip">Frontend Only</span>}
    </div>
  );
}

export function PinnedSystems({ systems }: { systems: System[] }) {
  return (
    <section aria-labelledby="pinned-systems-heading">
      <div className="builder-section-heading">
        <FolderGit2 size={18} aria-hidden="true" />
        <h2 id="pinned-systems-heading">Pinned systems</h2>
      </div>
      {systems.length ? (
        <div className="builder-pins">
          {systems.map((system) => (
            <article key={system.id}>
              <SystemTitle system={system} />
              <p>{system.tagline || system.description}</p>
              <SystemFacts system={system} showStars />
            </article>
          ))}
        </div>
      ) : <p className="builder-empty">No systems posted yet.</p>}
    </section>
  );
}

export default function ProfileSystems({ systems, own = false, signedIn, starred = false }: {
  systems: System[]; own?: boolean; signedIn: boolean; starred?: boolean;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const visible = systems.filter(({ title, tagline, description, tech_stack }) =>
    [title, tagline, description, ...tech_stack].some((value) => value.toLowerCase().includes(term)));

  return (
    <section id={own ? "your-systems" : undefined} aria-label={starred ? "Starred systems" : "Systems"}>
      <div className="builder-system-tools">
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          aria-label="Find a system" placeholder="Find a system..." />
        {own && <Link className="button primary" href="/post"><Plus size={16} aria-hidden="true" /> New</Link>}
      </div>
      {visible.length ? (
        <ul className="builder-system-list">
          {visible.map((system) => (
            <li key={system.id}>
              <div className="builder-system-copy">
                <SystemTitle system={system} />
                <p>{system.tagline || system.description}</p>
                <SystemFacts system={system} />
              </div>
              <div className="builder-system-actions">
                <StarButton system={system} signedIn={signedIn} />
                {own && <SystemManagement system={system} />}
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="builder-empty" role="status">
        {term ? "No systems match your search." : starred ? "No starred systems yet." : "No systems posted yet."}
      </p>}
    </section>
  );
}
