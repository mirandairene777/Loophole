import Link from "next/link";
import { Activity, FileCode2, Link2, PenSquare, Upload } from "lucide-react";
import { loginUrl } from "@/lib/navigation";
import type { Profile } from "@/lib/systems";
import BuilderAvatar from "./BuilderAvatar";
import { MotionLink } from "./ui/motion-primitives";

const actions = [
  { label: "Upload Build ZIP", icon: Upload, href: "/post#build-zip" },
  { label: "Live URL / API", icon: Link2, href: "/post#live-url" },
  { label: "Paste Schema / SQL", icon: FileCode2, href: "/audit" },
  { label: "Free-Tier Speedometer", icon: Activity, href: "/billing" },
] as const;

export default function QuickComposer({ profile, signedIn }: { profile: Profile | null; signedIn: boolean }) {
  const postUrl = signedIn ? "/post" : loginUrl("/post");
  return (
    <section className="composer" aria-label="Share a system">
      <div className="composer-row">
        <BuilderAvatar profile={profile} size={36} />
        <Link className="composer-input" href={postUrl}>
          Got a system, repo, schema, or architecture to stress-test?
        </Link>
        <Link className="composer-post" href={postUrl} aria-label="Create a post">
          <PenSquare size={15} aria-hidden="true" />
          <span>Share</span>
        </Link>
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
