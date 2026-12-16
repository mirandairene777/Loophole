"use client";

import { useOptimistic, useActionState, useId, useRef, useState } from "react";
import { Handshake, ThumbsUp, X } from "lucide-react";
import { useAnimationControls } from "motion/react";
import { burstOrigin, celebrate } from "@/components/ui/celebration";
import { MotionButton, SpringModal } from "@/components/ui/motion-primitives";
import { prefersReducedMotion } from "@/components/ui/use-prefers-reduced-motion";
import { collabRoles, type VoteSummary } from "@/lib/collaboration";
import { decideCollabRequest, sendCollabRequest, setUpvote } from "./activity-actions";

export function UpvoteButton({ systemId, feedbackId, vote }: {
  systemId: string; feedbackId: string; vote: VoteSummary;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [shown, update] = useOptimistic(vote);
  const pop = useAnimationControls();
  const [error, action, pending] = useActionState(async () => {
    const origin = burstOrigin(button.current);
    update({ voted: !vote.voted, count: vote.count + (vote.voted ? -1 : 1) });
    const result = await setUpvote(systemId, feedbackId, !vote.voted).catch(() => "Vote failed. Try again.");
    if (!result && !prefersReducedMotion()) {
      if (button.current) {
        pop.set({ scale: 1.1 });
        void pop.start({ scale: 1, transition: { type: "spring", stiffness: 400, damping: 23 } });
      }
      void celebrate(origin);
    }
    return result;
  }, "");
  return (
    <form action={action}>
      <MotionButton ref={button} animate={pop} type="submit" className="button vote-button" aria-pressed={shown.voted} disabled={pending}>
        <ThumbsUp size={16} aria-hidden="true" />Good catch <span className="vote-count">{shown.count}</span>
      </MotionButton>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

export function CollabOffer({ systemId }: { systemId: string }) {
  const [open, setOpen] = useState(false);
  const heading = useId();
  const [pitch, setPitch] = useState("");
  const [contact, setContact] = useState("");
  const [role, setRole] = useState("");
  const [error, action, pending] = useActionState(sendCollabRequest.bind(null, systemId), "");

  return (
    <>
      <MotionButton type="button" className="button primary" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <Handshake size={18} aria-hidden="true" />Offer to Collab
      </MotionButton>
      <SpringModal open={open} labelledBy={heading} onClose={() => setOpen(false)}>
        <div className="dialog-heading">
          <h2 id={heading}>Offer to Collab</h2>
          <MotionButton type="button" className="button icon-button" aria-label="Close collaboration offer" onClick={() => setOpen(false)}>
            <X size={18} />
          </MotionButton>
        </div>
        <form className="fields" action={action}>
          <label>Role<select name="role" required value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="" disabled>Choose a role</option>
            {collabRoles.map((value) => <option key={value}>{value}</option>)}
          </select></label>
          <label>Short pitch<textarea name="message" rows={4} required maxLength={1000} value={pitch} onChange={(event) => setPitch(event.target.value)} /></label>
          <label><span>Contact link <span className="optional-field">(optional)</span></span>
            <input name="contact" type="url" maxLength={2048} placeholder="https://" value={contact} onChange={(event) => setContact(event.target.value)} />
            <small>Share a Messenger, Discord, or GitHub link with the creator.</small>
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <MotionButton type="submit" className="button primary" disabled={pending}>{pending ? "Sending…" : "Send offer"}</MotionButton>
        </form>
      </SpringModal>
    </>
  );
}

export function CollabDecision({ systemId, requestId }: { systemId: string; requestId: string }) {
  const [error, action, pending] = useActionState(decideCollabRequest.bind(null, systemId, requestId), "");
  return (
    <form action={action}>
      <div className="feedback-controls">
        <MotionButton type="submit" name="decision" value="accepted" className="button primary" disabled={pending}>Accept</MotionButton>
        <MotionButton type="submit" name="decision" value="declined" className="button" disabled={pending}>Decline</MotionButton>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
