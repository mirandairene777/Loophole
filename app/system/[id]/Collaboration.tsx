import Link from "next/link";
import { ArrowUpRight, Handshake } from "lucide-react";
import BuilderAvatar from "@/components/BuilderAvatar";
import type { CollabRequest, CollabStatus } from "@/lib/collaboration";
import { loginUrl } from "@/lib/navigation";
import { httpsUrl, profileUrl, type System } from "@/lib/systems";
import { CollabDecision, CollabOffer } from "./ActivityForms";

function Status({ status }: { status: CollabStatus }) {
  const names = { pending: "Pending", accepted: "Accepted", declined: "Declined" };
  return <span className={"chip request-" + status}>{names[status]}</span>;
}

export function CollabInvite({ system, viewerId, request }: {
  system: System; viewerId?: string; request?: CollabRequest;
}) {
  const canOffer = system.collab_open && (!request || request.status === "declined");
  return (
    <>
      {request && <p className="collab-status" role="status">Your collaboration offer <Status status={request.status} /></p>}
      {canOffer && (viewerId
        ? <CollabOffer systemId={system.id} />
        : <Link className="button primary" href={loginUrl("/system/" + system.id)}>
            <Handshake size={18} aria-hidden="true" />Offer to Collab
          </Link>)}
    </>
  );
}

export function CollabInbox({ systemId, requests }: { systemId: string; requests: CollabRequest[] }) {
  return (
    <section className="panel detail-body board" aria-labelledby="collab-heading">
      <h2 id="collab-heading">Collaboration requests</h2>
      {requests.length ? requests.map((request) => {
        const sender = request.sender;
        const contact = httpsUrl(request.contact_link);
        return (
          <article className="feedback-entry" key={request.id}>
            <div className="card-byline">
              <div className="creator">
                <BuilderAvatar profile={sender} size={34} />
                <div>
                  <strong>{sender?.full_name || sender?.username || "Member"}</strong>
                  {sender?.username && <Link prefetch={true} href={profileUrl(sender.username)} className="handle">@{sender.username}</Link>}
                </div>
              </div>
              <div className="chips"><span className="chip">{request.role_offered}</span><Status status={request.status} /></div>
            </div>
            <p className="preserve">{request.message}</p>
            <div className="feedback-controls">
              {contact && <a href={contact} className="button" target="_blank" rel="noopener noreferrer">Contact link <ArrowUpRight size={15} /></a>}
              {request.status === "pending" && <CollabDecision systemId={systemId} requestId={request.id} />}
            </div>
          </article>
        );
      }) : <p>No collaboration requests yet.</p>}
    </section>
  );
}
