import AiAuditPanel from "@/components/AiAuditPanel";
import { getSavedAudit } from "@/lib/ai/data";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { architectureType } from "@/lib/readiness";
import StudioTabs from "@/components/StudioTabs";
import AppShell from "@/components/AppShell";
import { demos, scenarios } from "@/lib/demo";
import { getViewer, getFeed } from "@/lib/data";
import ShareReport from "@/components/ShareReport";

export default async function Stress({searchParams}:{searchParams:Promise<{sample?:string;system?:string}>}) {
  const viewer = await getViewer();
  const systems = viewer ? (await getFeed()).filter(s => s.user_id === viewer.user.id) : [];
  const {sample,system} = await searchParams;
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
        <p>Publish your system flow to check edge cases, access rules and scaling limits. Open a system you own to run its audit.</p>
        <div className="chips"><a className="button primary" href="/post">Share a system →</a>
          {systems.map(s => <a key={s.id} className="button" href={"/stress?system="+s.id}>{s.title}</a>)}
        </div>
      </section>
      {selected && saved ? <AiAuditPanel key={selected.id} systemId={selected.id} architecture={architecture} initialAudit={saved.audit}
        owner unavailable={saved.unavailable ?? (!isGeminiConfigured() ? "AI reviews are unavailable." : null)} /> :
      <section className="panel studio-intro">
        <h2>Sample reports</h2>
        <div className="chips">{demos.map(s => <a className="button" aria-current={s === current ? "page" : undefined} key={s.id} href={"/stress?sample="+s.id}>{s.title.split(" · ")[0]}</a>)}</div>
        <p>{current.description}</p>
        <div className="review-note" data-tag={tag}><strong>{tag}</strong><p>{finding}</p></div>
        <p>{response}</p>
        <a className="button" href={"/system/"+current.id+"#feedback-board"}>Read thread</a>
        <ShareReport title={"Sample review · "+current.title} summary={finding} />
      </section>}
    </div>
  </AppShell>;
}
