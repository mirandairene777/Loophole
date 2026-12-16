"use client";
import { useEffect, useState } from "react";
import { Share2 } from "lucide-react";

export default function ShareSystem({path}:{path:string}) {
  const [status,setStatus] = useState("");
  useEffect(()=>{
    if (!status) return;
    const timeout = setTimeout(()=>setStatus(""),2500);
    return ()=>clearTimeout(timeout);
  },[status]);
  return <button type="button" className="post-action" onClick={async()=>{
    try {await navigator.clipboard.writeText(new URL(path,location.origin).href);setStatus("Link copied");}
    catch {setStatus("Clipboard unavailable");}
  }}><Share2 size={15}/><span>Share</span>{status && <strong className="copy-toast" role="status">{status}</strong>}</button>;
}
