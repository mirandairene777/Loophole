"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

const PostForm = dynamic(()=>import("@/app/post/PostForm"),{loading:()=> <p role="status">Opening editor…</p>});
export function ComposeButton({children,className,seed}:{children:ReactNode;className:string;seed?:string}) {
  return <button type="button" aria-label={className === "nav-post" ? "Post System / AI Scan" : undefined} className={className} onClick={()=>window.dispatchEvent(new CustomEvent("compose",{detail:seed}))}>{children}</button>;
}
export default function Composer() {
  const panel = useRef<HTMLDialogElement>(null);
  const [seed,setSeed] = useState<string>();
  useEffect(()=>{
    function show(event:Event) {
      setSeed((event as CustomEvent<string>).detail || "");
      panel.current?.showModal();
    }
    window.addEventListener("compose",show);
    return ()=>window.removeEventListener("compose",show);
  },[]);
  return <dialog ref={panel} className="studio-drawer" aria-label="Post system or run AI scan">
    <header><h2>System studio</h2><button type="button" aria-label="Close studio" onClick={()=>panel.current?.close()}><X/></button></header>
    {seed !== undefined && <PostForm key={seed} review={false} seed={seed} onPublished={()=>{panel.current?.close();setSeed(undefined)}} />}
  </dialog>;
}
