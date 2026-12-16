"use client";

import { useOptimistic, useActionState, useRef, useState } from "react";
import { BadgeCheck, Check, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { burstOrigin, celebrate } from "@/components/ui/celebration";
import { MotionButton } from "@/components/ui/motion-primitives";
import { usePrefersReducedMotion } from "@/components/ui/use-prefers-reduced-motion";
import { categories } from "@/lib/systems";
import { deleteFeedback, submitFeedback, verifyFeedback, type FeedbackResult } from "./actions";

const tags = {
  "Security Loophole": "Security Gap",
  "UX Friction": "UI Suggestion",
  "Scale Bottleneck": "Logic Loophole",
  "Architecture Tip": "Logic Loophole",
} as const;

export function FeedbackForm({ systemId, parent, group }: { systemId: string; parent?: string; group?: string }) {
  const [category, setCategory] = useState<string>(parent ? "Reply" : "Security Loophole");
  const [draft, preview] = useOptimistic("");
  const [content, setContent] = useState("");
  const [status, action, busy] = useActionState(async (_: FeedbackResult | null, data: FormData) => {
    if (!content.trim()) return {ok:false,message:"Enter a review first."};
    const tag = tags[category as keyof typeof tags];
    data.set("category", group ?? tag ?? category);
    data.set("content", (parent ? "[reply:"+parent+"] " : "") + (tag ? "["+category+"] " : "") + content.trim());
    preview(content);
    const result = await submitFeedback(systemId, data).catch(() => ({ok:false,message:"Could not post. Your draft is still here."}));
    if (result.ok) setContent("");
    return result;
  }, null);
  return (
    <form action={action} className="fields feedback-form">
      {draft && <article className="optimistic-review" role="status"><strong>You · Sending…</strong><p className="preserve">{draft}</p></article>}
      <label>Category<select name="category" required value={category} onChange={(event) => setCategory(event.target.value)}>
        {[...Object.keys(tags), ...(parent ? ["Reply"] : categories)].map((value) => <option key={value}>{value}</option>)}
      </select></label>
      <label>Feedback<textarea placeholder="Write your review. Wrap code in triple backticks." name="content" rows={4} maxLength={2940} required readOnly={busy} value={content} onChange={(event) => setContent(event.target.value)} /></label>
      <MotionButton type="submit" disabled={busy || !content.trim()} className="button primary">{busy ? "Posting…" : parent ? "Send reply" : "Post feedback"}</MotionButton>
      {status && <p role={status.ok ? "status" : "alert"} className={status.ok ? "notice" : "error"}>{status.message}</p>}
    </form>
  );
}

export function DeleteFeedbackForm({ systemId, feedbackId }: { systemId: string; feedbackId: string }) {
  const [error, action, busy] = useActionState(deleteFeedback.bind(null, systemId, feedbackId), "");
  return (
    <form action={action}>
      <MotionButton type="submit" disabled={busy} className="button icon-button delete-feedback"
        aria-label={busy ? "Deleting comment" : "Delete comment"} title="Delete comment">
        <Trash2 size={16} aria-hidden="true" />
      </MotionButton>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}

export function VerifyForm({ systemId, feedbackId }: { systemId: string; feedbackId: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const [status, action, busy] = useActionState(async (previous: string, data: FormData) => {
    const origin = burstOrigin(button.current);
    const result = await verifyFeedback(systemId, feedbackId, previous, data);
    if (result === "Verified.") void celebrate(origin, true);
    return result;
  }, "");
  return (
    <form action={action}>
      <MotionButton ref={button} type="submit" disabled={busy} className="button secondary">
        <Check size={16} aria-hidden="true" />{busy ? "Verifying…" : "Verify Loophole (+10 pts)"}
      </MotionButton>
      {status && <p role="status" className="notice">{status}</p>}
    </form>
  );
}

export function VerifiedBadge() {
  const reduced = usePrefersReducedMotion();
  return (
    <motion.span className="chip collab motion-reveal" initial={reduced ? false : { scale: 0.88 }}
      animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 17 }}>
      <BadgeCheck size={14} aria-hidden="true" />Verified
    </motion.span>
  );
}
