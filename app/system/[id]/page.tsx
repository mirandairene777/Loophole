import Link from "@/components/PendingLink";
import { notFound } from "next/navigation";
import { ArrowLeft, Link2, ThumbsUp, Users } from "lucide-react";
import AiAuditPanel from "@/components/AiAuditPanel";
import BuilderAvatar from "@/components/BuilderAvatar";
import PanelistChat from "@/components/PanelistChat";
import SandboxPlayer from "@/components/SandboxPlayer";
import { Creator, DemoLink, Preview } from "@/components/SystemCard";
import { AnimatedCounter, MotionLink } from "@/components/ui/motion-primitives";
import { getSavedAudit } from "@/lib/ai/data";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { getSystem, getSystemActivity, getViewer } from "@/lib/data";
import { loginUrl } from "@/lib/navigation";
import { architectureType } from "@/lib/readiness";
import { sandboxPreviewUrl } from "@/lib/sandbox";
import { categories, httpsUrl, profileUrl } from "@/lib/systems";
import { supabaseUrl } from "@/utils/supabase/config";
import { UpvoteButton } from "./ActivityForms";
import { CollabInbox, CollabInvite } from "./Collaboration";
import { DeleteFeedbackForm, FeedbackForm, VerifiedBadge, VerifyForm } from "./FeedbackForms";
import SystemLiveUpdates from "./SystemLiveUpdates";

export default async function SystemPage({ params }: { params: Promise<{ id: string }> }) {
  const [{id}, system, viewer] = await Promise.all([params,params.then(({id})=>getSystem(id)),getViewer()]);
  if (!system) notFound();
  const feedback = system.feedback ?? [];
  const parentOf = (text: string) => text.match(/^\[reply:([a-z0-9-]+)\] /i)?.[1];
  const roots = new Set(feedback.filter(f => !parentOf(f.content)).map(f => f.id));
  const viewerId = viewer?.user.id;
  const owner = viewerId === system.user_id;
  const architecture = architectureType(system.architecture_type);
  const [activity, savedAudit] = await Promise.all([
    system.demo ? null : getSystemActivity(id, viewerId, owner),
    system.demo ? { audit: null, unavailable: "AI audits run on published systems." } : getSavedAudit(id, architecture),
  ]);
  const geminiEnabled = isGeminiConfigured();
  const auditUnavailable = savedAudit.unavailable ??
    (!geminiEnabled ? "Configure Gemini to generate new audits." : null);
  const next = loginUrl("/system/" + id);
  const sandboxUrl = sandboxPreviewUrl(supabaseUrl, system.sandbox_index_url, system.user_id);
  const previewSource = sandboxUrl ?? (system.demo ? system.live_demo_url : system.live_demo_url?.startsWith("https://github.com/") ? null : httpsUrl(system.live_demo_url));

  return (
    <main className="detail-page">
      {activity && <SystemLiveUpdates systemId={id} viewerId={viewerId} />}
      <Link className="back" href="/"><ArrowLeft size={16} /> Explore systems</Link>
      <article className="panel detail">
        <div className="detail-body">
          <div className="card-byline"><Creator system={system} />
            <div className="chips">
              {system.is_private && <span className="chip"><Link2 size={14} />Unlisted</span>}
              {system.collab_open && <span className="chip collab"><Users size={14} />Open for Collab</span>}
            </div>
          </div>
          <h1>{system.title}</h1>
          <p>{system.tagline}</p>
          <div className="chips">{system.tech_stack.map((tech) => <span key={tech} className="chip">{tech}</span>)}</div>
        </div>
        {system.thumbnail_url && <Preview system={system} priority />}
        <div className="detail-body">
          <div className="detail-actions" id="collab">
            {system.live_demo_url && <DemoLink system={system} />}<span className="chip">{architecture}</span>
            {activity && !owner && <CollabInvite system={system} viewerId={viewerId} request={activity.ownRequest} />}
          </div>
          <h2>System flow</h2>
          <p className="preserve">{system.description}</p>
          {!!system.feedback_needed.length && <><h2>Feedback requested</h2>
            <div className="chips">{system.feedback_needed.map((tag) => <span key={tag} className="chip">{tag}</span>)}</div>
          </>}
        </div>
      </article>
      {previewSource && <SandboxPlayer key={previewSource} title={system.title} source={previewSource}
        uploaded={Boolean(sandboxUrl)} sample={system.demo} />}
      {system.demo ? <section className="panel studio-intro"><h2>AI Stress-Tester</h2><p>Explore a sample report for {system.title}.</p><Link className="button" href={"/stress?sample="+id}>Open sample report →</Link></section> : <AiAuditPanel key={"audit-" + id} systemId={id} architecture={architecture} initialAudit={savedAudit.audit}
        owner={owner && !system.demo} unavailable={auditUnavailable} />}
      <PanelistChat key={"panelist-" + id} systemId={id} enabled={geminiEnabled} />
      {activity && owner && <CollabInbox systemId={id} requests={activity.requests} />}
      <section className="panel detail-body board" id="feedback-board">
        <h2>Peer reviews</h2>
        {!system.demo && !activity && <p className="notice">The Phase 2 migration enables upvotes and collaboration requests.</p>}
        {categories.map((category) => {
          const entries = feedback.filter(item => item.category === category && !roots.has(parentOf(item.content) ?? ""))
            .flatMap(root => [root, ...feedback.filter(f => parentOf(f.content) === root.id).reverse()]);
          if (!entries.length) return null;
          return <section key={category} className="feedback-category">
            <h3>{category} <span className="chip">{entries.length}</span></h3>
            {entries.length === 0 && <p className="muted">No feedback in this category yet.</p>}
            {entries.map((item) => {
              const parent = parentOf(item.content);
              const body = parent ? item.content.slice(item.content.indexOf("] ")+2) : item.content;
              const tag = body.match(/^\[(Security Loophole|UX Friction|Scale Bottleneck|Architecture Tip)\] /)?.[1];
              const vote = activity?.votes.get(item.id) ?? { count: 0, voted: false };
              return (
                <article key={item.id} id={"feedback-" + item.id} className={parent ? "feedback-entry reply" : "feedback-entry"}>
                  <div className="creator"><BuilderAvatar profile={item.author} size={27} />
                    <strong>{item.author?.full_name || item.author?.username || "Member"}</strong>
                    {!system.demo && item.author?.username && <Link prefetch={true} href={profileUrl(item.author.username)} className="handle">@{item.author.username}</Link>}
                    {item.is_verified && <VerifiedBadge />}
                  </div>
                  {tag && <span className="chip" data-tag={tag}>{tag}</span>}
                  <div className="preserve">{(tag ? body.slice(body.indexOf("] ")+2) : body).split("\x60\x60\x60").map((text,i) => i%2 ? <pre key={i}><code>{text}</code></pre> : text)}</div>
                  {!parent && !system.demo && viewer && <details><summary>Reply</summary>
                    <FeedbackForm systemId={id} parent={item.id} group={category} />
                  </details>}
                  <div className="feedback-controls">
                    {activity && (viewer
                      ? <UpvoteButton systemId={id} feedbackId={item.id} vote={vote} />
                      : <MotionLink href={next} className="button vote-button" aria-label={"Sign in to upvote. " + vote.count + " upvotes"}>
                          <ThumbsUp size={16} aria-hidden="true" />Good catch <span className="vote-count"><AnimatedCounter value={vote.count} /></span>
                        </MotionLink>)}
                    {system.demo && <button type="button" className="button vote-button" disabled><ThumbsUp size={16} />Good catch <span className="vote-count">0</span></button>}
                    {owner && item.user_id !== system.user_id && !item.is_verified && !system.demo
                      && <VerifyForm systemId={id} feedbackId={item.id} />}
                    {owner && !system.demo && <DeleteFeedbackForm systemId={id} feedbackId={item.id} />}
                  </div>
                </article>
              );
            })}
          </section>;
        })}
        {!feedback.length && <p>Be the first to review this system.</p>}
        {system.demo ? <p className="notice">This sample project shows how the feedback board works.</p>
          : viewer ? <FeedbackForm systemId={system.id} />
            : <Link className="button primary" href={next}>Sign in to leave feedback</Link>}
      </section>
    </main>
  );
}
