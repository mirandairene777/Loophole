"use client";

import { useRouter } from "next/navigation";
export default function ShareReport({title,summary}:{title:string;summary:string}) {
  const router = useRouter();
  return <button type="button" className="button share-report" onClick={() => {
    sessionStorage.setItem("reviewDraft", JSON.stringify({ title: title.slice(0,100), summary: summary.slice(0,5500) }));
    router.push("/post?review=1");
  }}>Post results to feed for peer review →</button>;
}
