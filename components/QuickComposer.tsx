import Link from "next/link";
import { GraduationCap, Handshake, Link2, PenSquare, Upload } from "lucide-react";
import { loginUrl } from "@/lib/navigation";
import type { Profile } from "@/lib/systems";
import BuilderAvatar from "./BuilderAvatar";
import { MotionLink } from "./ui/motion-primitives";

const actions = [
  { label: "Upload Build ZIP", icon: Upload },
  { label: "Live URL", icon: Link2 },
  { label: "Request Collab", icon: Handshake },
  { label: "Thesis Prep", icon: GraduationCap },
] as const;

export default function QuickComposer({ profile, signedIn }: { profile: Profile | null; signedIn: boolean }) {
  const postUrl = signedIn ? "/post" : loginUrl("/post");
  return (
    <section className="composer" aria-label="Share a system">
      <div className="composer-row">
        <BuilderAvatar profile={profile} size={36} />
        <Link className="composer-input" href={postUrl}>
          Got a localhost build or thesis system? Share it for a loophole check...
        </Link>
        <Link className="composer-post" href={postUrl} aria-label="Create a post">
          <PenSquare size={15} aria-hidden="true" />
          <span>Share</span>
        </Link>
      </div>
      <div className="composer-actions">
        {actions.map(({ label, icon: Icon }) => (
          <MotionLink key={label} className="composer-action" href={postUrl}>
            <Icon size={14} aria-hidden="true" />{label}
          </MotionLink>
        ))}
      </div>
    </section>
  );
}
