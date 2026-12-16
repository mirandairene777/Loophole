import { ComposeButton } from "@/components/Composer";
import Link from "@/components/PendingLink";
import AiAuditPanel from "@/components/AiAuditPanel";
import { getSavedAudit } from "@/lib/ai/data";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { architectureType } from "@/lib/readiness";
import { createClient } from "@/utils/supabase/server";
import StudioTabs from "@/components/StudioTabs";
import AppShell from "@/components/AppShell";
import { demos, scenarios } from "@/lib/demo";
import { getViewer } from "@/lib/data";
import ShareReport from "@/components/ShareReport";

export default async function Stress({searchParams}:{searchParams:Promise<{sample?:string;system?:string}>}) {
  const [viewer,{sample,system}] = await Promise.all([getViewer(),searchParams]);
  const systems = viewer ? (await (await createClient()).from("systems")
    .select("id,title,architecture_type").eq("user_id",viewer.user.id).order("created_at",{ascending:false})).data ?? [] : [];

  const selected = systems.find(item => item.id === system);
  const architecture = architectureType(selected?.architecture_type);
  const saved = selected ? await getSavedAudit(selected.id,architecture) : null;
  const index = Math.max(0,demos.findIndex(s => s.id === sample));
  const current = demos[index];
  const [tag, finding, response] = scenarios[index];
  return <AppShell active="/stress">
    <div className="tool-content">
      <StudioTabs />
      <section className="panel studio-intro">
        <h1>AI Stress-Tester</h1>
        <p>Check a draft for edge cases or choose a published system for a full audit.</p>
        <div className="chips"><ComposeButton className="button primary">Open AI scan drawer →</ComposeButton>
          {systems.map(s => <Link key={s.id} className="button" href={"/stress?system="+s.id}>{s.title}</Link>)}
        </div>
      </section>
      {selected && saved ? <AiAuditPanel key={selected.id} systemId={selected.id} architecture={architecture} initialAudit={saved.audit}
        owner unavailable={saved.unavailable ?? (!isGeminiConfigured() ? "AI reviews are unavailable." : null)} /> :
      <section className="panel studio-intro">
        <h2>Sample reports</h2>
        <div className="chips">{demos.map(s => <Link className="button" aria-current={s === current ? "page" : undefined} key={s.id} href={"/stress?sample="+s.id}>{s.title.split(" · ")[0]}</Link>)}</div>
        <p>{current.description}</p>
        <div className="review-note" data-tag={tag}><strong>{tag}</strong><p>{finding}</p></div>
        <p>{response}</p>
        <Link className="button" href={"/system/"+current.id+"#feedback-board"}>Read thread</Link>
        <ShareReport title={"Sample review · "+current.title} summary={finding} />
      </section>}
    </div>
  </AppShell>;
}
