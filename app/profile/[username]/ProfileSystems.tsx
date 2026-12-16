"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Bug, Plus } from "lucide-react";
import StarButton from "@/components/StarButton";
import { Badge } from "@/components/ui/badge";
import { httpsUrl, isLoophole, type System } from "@/lib/systems";
import { SystemManagement } from "./ProfileControls";

export default function ProfileSystems({systems,signedIn,own=false,starred=false,pinned=false}:{
  systems:System[];signedIn:boolean;own?:boolean;starred?:boolean;pinned?:boolean;
}) {
  const [search,setSearch]=useState("");
  const term=search.trim().toLowerCase();
  const visible=term ? systems.filter(s=>[s.title,s.tagline,s.description,...s.tech_stack].join(" ").toLowerCase().includes(term)) : systems;
  return <section id={own ? "your-systems" : undefined} aria-label={pinned?"Pinned systems":starred?"Starred systems":"Systems"}>
    {!pinned && <div className="builder-system-tools">
      <input type="search" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Find a system" placeholder="Find a system or stack…"/>
      {own && <Link prefetch={false} className="button primary" href="/post"><Plus size={15}/>New</Link>}
    </div>}
    <div className="profile-projects">
      {visible.map(s=>{
        const link="/system/"+s.id;
        const demo=s.demo?s.live_demo_url:httpsUrl(s.live_demo_url);
        const catches=s.loophole_count ?? s.feedback?.filter(f=>isLoophole(f.category)).length ?? 0;
        return <article key={s.id}>
          <div className="chips">
            <Badge>{s.is_private?"Unlisted":"Public"}</Badge>
            {s.collab_open && <span className="status-pill open">Collab Open</span>}
            <span className="score-chip">{s.readiness_score == null ? "AI · Unscored" : "AI readiness · "+s.readiness_score+"/100"}</span>
          </div>
          <h3><Link prefetch={false} href={link}>{s.title}</Link></h3>
          <p>{s.tagline || s.description}</p>
          <div className="chips">{s.tech_stack.map(t=><span className="tech-pill" key={t}>#{t.toLowerCase().replace(/[^a-z0-9]/g,"")}</span>)}</div>
          <footer>
            <StarButton system={s} signedIn={signedIn}/>
            <Link prefetch={false} href={link+"#feedback-board"} aria-label={catches+" loopholes"}><Bug size={15}/>{catches}</Link>
            {demo && <a href={demo} rel="noopener noreferrer" target="_blank">{demo.startsWith("https://github.com/")?"Repo":"Live demo"}<ArrowUpRight size={14}/></a>}
            <Link className="button" prefetch={false} href={link}>Inspect →</Link>
          </footer>
          {own && <SystemManagement system={s}/>}
        </article>;
      })}
    </div>
    {!visible.length && <p className="builder-empty" role="status">{term?"No systems match your search.":starred?"No starred systems yet.":pinned?"No public systems yet.":"No systems posted yet."}</p>}
  </section>;
}
