import Link from "next/link";
import { Aperture, Plus } from "lucide-react";
import { getNotifications, getViewer } from "@/lib/data";
import { loginUrl } from "@/lib/navigation";
import { timeAgo } from "@/lib/time";
import GlobalSearch from "./GlobalSearch";
import NotificationBell from "./NotificationBell";
import UserMenu from "./UserMenu";
import { MotionLink, MotionPoints } from "./ui/motion-primitives";

export default async function Navbar() {
  const [viewer, notifications] = await Promise.all([getViewer(), getNotifications()]);
  const guest = viewer?.user.is_anonymous === true;
  const displayName = guest
    ? viewer?.profile?.full_name || "Guest Builder"
    : viewer?.profile?.full_name || viewer?.profile?.username || viewer?.user.email || "Member";

  return (
    <header className="site-header">
      <nav className="nav-wrap max-w-[1600px] w-full mx-auto px-4 lg:px-6" aria-label="Main navigation">
        <Link href="/" className="wordmark"><span className="brand-icon"><Aperture size={19} /></span>Loophole</Link>

        <GlobalSearch />

        <div className="nav-actions">
          {viewer && <MotionPoints value={viewer.profile?.loophole_points ?? 0} />}
          <MotionLink className="nav-post" href={viewer ? "/post" : loginUrl("/post")}>
            <Plus size={15} aria-hidden="true" />Post
          </MotionLink>
          {viewer ? (
            <>
              <NotificationBell
                userId={viewer.user.id}
                initial={notifications.map((item) => ({ ...item, time: timeAgo(item.created_at) }))}
              />
              <UserMenu profile={viewer.profile} displayName={displayName} guest={guest} />
            </>
          ) : (
            <MotionLink className="nav-signin" href="/login">Sign in</MotionLink>
          )}
        </div>
      </nav>
    </header>
  );
}
