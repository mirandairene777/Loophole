import { ComposeButton } from "./Composer";
import { Activity, FileCode2, Link2, PenSquare, Upload } from "lucide-react";
import { loginUrl } from "@/lib/navigation";
import type { Profile } from "@/lib/systems";
import BuilderAvatar from "./BuilderAvatar";
import { MotionLink } from "./ui/motion-primitives";

const actions = [
  { label: "Upload Build ZIP", icon: Upload, href: "/post#build-zip" },
  { label: "Repo or URL", icon: Link2, href: "/post#live-url" },
  { label: "Scan SQL or repo", icon: FileCode2, href: "/scanner" },
  { label: "Free-Tier Speedometer", icon: Activity, href: "/billing" },
] as const;

export default function QuickComposer({ profile, signedIn }: { profile: Profile | null; signedIn: boolean }) {

  return (
    <section className="composer" aria-label="Share a system">
      <div className="composer-row">
        <BuilderAvatar profile={profile} size={36} />
        <ComposeButton className="composer-input">
          What should builders test?
        </ComposeButton>
        <ComposeButton className="composer-post" aria-label="Create a post">
          <PenSquare size={15} aria-hidden="true" />
          <span>Share</span>
        </ComposeButton>
      </div>
      <div className="composer-actions">
        {actions.map(({ label, icon: Icon, href }) => (
          <MotionLink key={label} className="composer-action" href={!signedIn && href.startsWith("/post") ? loginUrl(href) : href}>
            <Icon size={14} aria-hidden="true" />{label}
          </MotionLink>
        ))}
      </div>
    </section>
  );
}
