import { displayHandle } from "@/utils/ranks";
import Image from "next/image";
import Link from "@/components/PendingLink";
import type { ReactNode } from "react";
import {
  ArrowUpRight, Bug, ExternalLink, Layers3, MessageSquare, Play, TriangleAlert,
} from "lucide-react";
import { architectureType, isReadinessScore, readinessTier } from "@/lib/readiness";
import { httpsUrl, isLoophole, profileUrl, type System } from "@/lib/systems";
import { timeAgo } from "@/lib/time";
import BuilderAvatar from "./BuilderAvatar";
import HunterBadge from "./HunterBadge";
import { MotionAnchor } from "./ui/motion-primitives";
import { Badge } from "./ui/badge";
import ShareSystem from "./ShareSystem";
import { ComposeButton } from "./Composer";
import StarButton from "./StarButton";

function techLabel(tag: string) {
  return "#" + tag.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function Creator({ system }: { system: System }) {
  const creator = system.creator;
  return <div className="creator">
    <BuilderAvatar profile={creator} />
    <div className="creator-copy">
      <div className="creator-line">
        <strong>{creator?.full_name || displayHandle(creator?.username)}</strong>
        {creator && creator.loophole_points >= 10 && !system.demo && <Badge className="text-emerald-300">Verified catch</Badge>}
        {creator && <HunterBadge points={creator.loophole_points} />}
        <span className="post-time mono" suppressHydrationWarning>· {timeAgo(system.created_at)}</span>
      </div>
      <div className="creator-sub">
        {system.demo && <><Badge>Sample</Badge><span className="mono">@{creator?.username}</span></>}
        {!system.demo && creator?.username && <Link prefetch={true} className="handle mono" href={profileUrl(creator.username)}>@{displayHandle(creator.username)}</Link>}
        {creator && <span className="role">{creator.role_tag}</span>}
      </div>
    </div>
  </div>;
}

export function Preview({ system, priority = false }: { system: System; priority?: boolean }) {
  const image = system.demo ? system.thumbnail_url : httpsUrl(system.thumbnail_url);
  return (
    <div className="preview">
      {image ? <Image src={image} alt={system.title + " screenshot"} fill sizes="(max-width: 760px) 100vw, 720px" preload={priority} unoptimized={!system.demo} />
        : <div className="preview-empty"><Layers3 size={32} /><span>{system.title}</span></div>}
    </div>
  );
}

export function DemoLink({ system }: { system: System }) {
  const url = system.demo ? system.live_demo_url : httpsUrl(system.live_demo_url);
  return url ? <MotionAnchor className="button" href={url} target="_blank" rel="noopener noreferrer">
    {url.startsWith("https://github.com/") ? "View repository" : "Live demo"} <ArrowUpRight size={16} aria-hidden="true" />
  </MotionAnchor> : null;
}

export default function SystemCard({ system, priority, signedIn, onOptimisticStar, onStarError, management }: {
  system: System;
  priority?: boolean;
  signedIn: boolean;
  onOptimisticStar?: (id: string, starred: boolean) => void;
  onStarError?: (message: string) => void;
  management?: ReactNode;
}) {
  const loopholes = system.loophole_count
    ?? system.feedback?.filter(({ category }) => isLoophole(category)).length ?? 0;
  const comments = system.comment_count ?? system.feedback?.length ?? 0;
  const score = isReadinessScore(system.readiness_score) ? system.readiness_score : null;
  const tier = score === null ? null : readinessTier(score);
  const demoUrl = system.demo ? system.live_demo_url : httpsUrl(system.live_demo_url);
  const systemUrl = "/system/" + system.id;
  const repository = demoUrl?.startsWith("https://github.com/");
  const canPreview = Boolean((demoUrl && !repository) || system.sandbox_index_url);
  const topFinding = system.top_finding ?? system.feedback?.find(
    ({ category, is_verified }) => is_verified && isLoophole(category),
  )?.content.trim().split(/\r?\n/, 1)[0]?.slice(0, 180);

  const tag = topFinding?.match(/^\[(Security Loophole|UX Friction|Scale Bottleneck|Architecture Tip)\]/)?.[1] ?? system.finding_label ?? "Peer review";
  return (
    <article className="panel system-card post-card">
      <header className="post-head">
        <Creator system={system} />
        {system.collab_open ? <Link href={systemUrl+"#collab"} className="status-pill open"><span className="status-dot"/>Open for Collab</Link> : system.feedback_needed.includes("Thesis Defense Prep") && <Badge>Defense Prep</Badge>}
      </header>
      <div className="post-body">
        <h2 className="post-title"><Link prefetch={false} href={systemUrl}>{system.title}</Link></h2>
        <p className="post-tagline">{system.tagline}</p>
        <div className="post-badges">
          <span className="chip architecture-pill">{architectureType(system.architecture_type)}</span>
          {tier
            ? <span className={"chip readiness-badge readiness-" + tier.tone} title={tier.label}>
                <progress max={100} value={score ?? 0}/><span className="mono">{score}/100 AI Stress Score</span>
              </span>
            : <span className="chip">{loopholes ? loopholes + " found" : system.demo ? "Peer review" : "Readiness pending"}</span>}
        </div>
        {!!system.tech_stack.length && (
          <div className="chips post-tech">
            {system.tech_stack.map((tech) => (
              <span key={tech} className="chip tech-pill mono" title={tech}>{techLabel(tech)}</span>
            ))}
          </div>
        )}
        {topFinding && <div className="top-finding" title={topFinding}>
          <TriangleAlert size={15} aria-hidden="true" />
          <span><strong data-tag={tag}>{tag}</strong> {topFinding.replace(/^\[[^\]]+\] /,"")}</span>
        </div>}
        {(canPreview || system.thumbnail_url) && <div className="post-preview">
          <Preview system={system} priority={priority} />
          {canPreview && (
            <Link className="preview-launch" href={systemUrl + "#preview-heading"}>
              <Play size={13} fill="currentColor" aria-hidden="true" />{system.sandbox_index_url ? "Launch Sandbox" : "Open preview"}
            </Link>
          )}
        </div>}
      </div>

      <footer className="post-actions">
        <StarButton system={system} signedIn={signedIn} onOptimisticStar={onOptimisticStar} onError={onStarError} />
        <Link className="post-action" href={systemUrl + "#feedback-board"}>
          <Bug size={15} aria-hidden="true" />
          <span>{loopholes} {loopholes === 1 ? "Loophole" : "Loopholes"}</span>
        </Link>
        <Link className="post-action" href={systemUrl + "#feedback-board"}>
          <MessageSquare size={15} aria-hidden="true" />
          <span>{comments} {comments === 1 ? "Reply" : "Replies"}</span>
        </Link>
        <ComposeButton className="post-action" seed={system.title+" — "+system.tagline}>Run AI Stress-Test</ComposeButton>
        <ShareSystem path={systemUrl}/>
        {demoUrl
          ? <MotionAnchor className="post-action is-demo" href={demoUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={15} aria-hidden="true" /><span>{repository ? "Repository" : "Live Demo"}</span>
            </MotionAnchor>
          : system.sandbox_index_url
            ? <Link className="post-action is-demo" href={systemUrl + "#preview-heading"}>
                <ExternalLink size={15} aria-hidden="true" /><span>Live Demo</span>
              </Link>
            : <Link className="post-action is-demo" href={systemUrl}>Review →</Link>}
      </footer>
      {management}
    </article>
  );
}
