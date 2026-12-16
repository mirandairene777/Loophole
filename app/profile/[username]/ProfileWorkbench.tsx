"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { BookOpen, Bug, FolderGit2, Star, Activity } from "lucide-react";
import type { BuilderLoophole } from "@/lib/data";
import type { FollowCounts } from "@/lib/social";
import type { Profile, System } from "@/lib/systems";
import { timeAgo } from "@/lib/time";
import { ProfileControls } from "./ProfileControls";
import ProfileSystems from "./ProfileSystems";

const tabs = [
  ["overview","Overview",BookOpen],["systems","Systems",FolderGit2],
  ["loopholes","Loopholes Caught",Bug],["starred","Starred",Star],
] as const;
type Tab = typeof tabs[number][0];
function tabFor(value:string|null) {
  return tabs.find(([key])=>key===value)?.[0] ?? "overview";
}

type Props = {
  profile: Profile; own:boolean; signedIn:boolean; demo:boolean; counts:FollowCounts;
  initialFollowing:boolean; initialTab:string; canonical:string;
  systems:System[]; starredSystems:System[]; loopholesCaught:BuilderLoophole[];
  recent:{date:string;title:string;href:string;action:string}[]; children:ReactNode;
};

export default function ProfileWorkbench({profile,own,signedIn,demo,counts,initialFollowing,
  initialTab,canonical,systems,starredSystems,loopholesCaught,recent,children}:Props) {
  const [activeTab,setActiveTab] = useState<Tab>(()=>tabFor(initialTab));
  useEffect(()=>{
    function sync() {setActiveTab(tabFor(new URL(location.href).searchParams.get("tab")));}
    const url = new URL(location.href);
    const path = "/profile/"+encodeURIComponent(canonical);
    if (url.pathname !== path) {
      url.pathname = path;
      window.history.replaceState(null,"",url);
    }
    sync();
    window.addEventListener("popstate",sync);
    return ()=>window.removeEventListener("popstate",sync);
  },[canonical,initialTab]);
  function switchTab(tab:Tab) {
    setActiveTab(tab);
    const url = new URL(location.href);
    url.hash = "";
    url.searchParams.set("tab",tab);
    window.history.replaceState(null,"",url);
  }
  const totals = {overview:null,systems:systems.length,loopholes:loopholesCaught.length,starred:starredSystems.length};
  return <main className="profile-workbench">
    <ProfileControls profile={profile} own={own} signedIn={signedIn} demo={demo}
      counts={counts} initialFollowing={initialFollowing} systemCount={systems.length}/>
    <nav className="profile-tabs" aria-label="Builder profile">
      {tabs.map(([id,label,Icon])=><button type="button" key={id} aria-pressed={activeTab===id}
        aria-controls={"pane-"+id} onClick={()=>switchTab(id)}>
        <Icon size={16}/>{label}{totals[id]!==null && <span>{totals[id]}</span>}
      </button>)}
    </nav>
    <div id="pane-overview" hidden={activeTab!=="overview"}>
      <h2><FolderGit2 size={18}/>Pinned systems</h2>
      <ProfileSystems systems={systems.filter(s=>!s.is_private).slice(0,6)} signedIn={signedIn} pinned/>
      {children}
      <section className="profile-log">
        <h2><Activity size={18}/>Recent builder activity</h2>
        {recent.length ? recent.map(event=><Link prefetch={false} key={event.href} href={event.href}>
          <span>{event.action} <strong>{event.title}</strong></span>
          <time dateTime={event.date} suppressHydrationWarning>{timeAgo(event.date)}</time>
        </Link>) : <p className="muted">No recent activity.</p>}
      </section>
    </div>
    <div id="pane-systems" hidden={activeTab!=="systems"}>
      <ProfileSystems systems={systems} signedIn={signedIn} own={own}/>
    </div>
    <section id="pane-loopholes" hidden={activeTab!=="loopholes"}>
      {loopholesCaught.map(item=>{
        const tag = item.content.match(/^\[(Security Loophole|Scale Bottleneck|Architecture Tip|UX Friction)\] /)?.[1];
        const label = tag ?? (item.category==="Security Gap" ? "Security Loophole" : item.category);
        return <article className="profile-finding" key={item.id}>
          <div className="chips"><span className="chip" data-tag={label}>{label}</span>
            <span className="mono">{item.is_verified ? "+10 pts · Verified" : "Awaiting verification"}</span></div>
          <h3><Link prefetch={false} href={"/system/"+item.system.id+"#feedback-"+item.id}>{item.system.title}</Link></h3>
          <p>{tag ? item.content.slice(tag.length+3) : item.content}</p>
        </article>;
      })}
      {!loopholesCaught.length && <p className="builder-empty">No loopholes reported yet.</p>}
    </section>
    <div id="pane-starred" hidden={activeTab!=="starred"}>
      <ProfileSystems systems={starredSystems} signedIn={signedIn} starred/>
    </div>
  </main>;
}
