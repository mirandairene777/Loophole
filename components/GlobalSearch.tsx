"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import Link from "./PendingLink";
import { profileUrl } from "@/lib/systems";

type Index = {
  systems: {id:string;title:string;tech_stack:string[];creator?:string}[];
  builders: {username:string;full_name:string|null}[];
};

export default function GlobalSearch() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query,setQuery] = useState("");
  const [index,setIndex] = useState<Index>();
  const [failed,setFailed] = useState(false);
  function open() {
    if (dialog.current?.open || document.querySelector("dialog[open]")) return;
    dialog.current?.showModal();
    dialog.current?.querySelector("input")?.focus();
    setFailed(false);
    fetch("/api/search").then(r => {if(!r.ok) throw Error(); return r.json()}).then(setIndex).catch(()=>setFailed(true));
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); open(); }
    }
    window.addEventListener("keydown",shortcut);
    return () => window.removeEventListener("keydown",shortcut);
  },[]);
  const term = query.trim().replace(/^[@#]/,"").toLowerCase();
  const matches = (text:string) => text.toLowerCase().includes(term);
  const systems = index?.systems.filter(s => matches([s.title,s.creator,...s.tech_stack].join(" "))).slice(0,6) ?? [];
  const builders = index?.builders.filter(b => matches([b.full_name,b.username].join(" "))).slice(0,4) ?? [];
  const stacks = [...new Set(index?.systems.flatMap(s => s.tech_stack))].filter(matches).slice(0,6);
  const close = () => dialog.current?.close();
  return <>
    <button className="nav-search" onClick={open} aria-label="Search systems"><Search size={15}/>Search systems, stacks, builders<kbd>⌘K</kbd></button>
    <dialog onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();close();}}} className="palette" ref={dialog} aria-label="Search Loophole" onClose={()=>setQuery("")}>
      <form action="/" role="search" onSubmit={e=>{e.preventDefault(); const first = dialog.current?.querySelector<HTMLAnchorElement>(":scope > a"); if(first) first.click(); else {close();router.push("/?q="+encodeURIComponent(query))}}}>
        <Search size={18}/><input type="search" name="q" aria-label="Search systems" placeholder="Find a system, stack or builder" value={query} onChange={e=>setQuery(e.target.value)}/>
        <button type="button" onClick={close} aria-label="Close search"><X size={18}/></button>
      </form>
      {failed && <p>Search unavailable. Press Enter to search the feed.</p>}
      {!failed && !index && <p>Loading search…</p>}
      {index && !systems.length && !builders.length && !stacks.length && <p>No matches. Press Enter to search the full feed.</p>}
      <div className="chips">{stacks.map(t=><Link key={t} className="chip" href={"/?tech="+encodeURIComponent(t)} onClick={close}>#{t}</Link>)}</div>
      {systems.map(s=><Link key={s.id} prefetch={false} href={"/system/"+s.id} onClick={close}>{s.title}<small>{s.creator}</small></Link>)}
      {builders.map(b=><Link key={b.username} prefetch={false} href={profileUrl(b.username)} onClick={close}>@{b.username}<small>{b.full_name}</small></Link>)}
    </dialog>
  </>;
}
