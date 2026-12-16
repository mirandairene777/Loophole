import { displayHandle } from "@/utils/ranks";
import Link from "next/link";
import { Aperture, Plus } from "lucide-react";
import { getNotifications, getViewer } from "@/lib/data";
import { Suspense } from "react";
import { ComposeButton } from "./Composer";
import { timeAgo } from "@/lib/time";
import GlobalSearch from "./GlobalSearch";
import NotificationBell from "./NotificationBell";
import UserMenu from "./UserMenu";
import { MotionLink, MotionPoints } from "./ui/motion-primitives";

async function Notifications({userId}:{userId:string}) {
  const notifications = await getNotifications();
  return <NotificationBell userId={userId} initial={notifications.map(item=>({...item,time:timeAgo(item.created_at)}))}/>;
}

async function Account() {
  const viewer = await getViewer();
  const displayName = viewer?.profile?.full_name || displayHandle(viewer?.profile?.username);

  return <>
          {viewer && <MotionPoints value={viewer.profile?.loophole_points ?? 0} />}

          {viewer ? (
            <>
              <Suspense fallback={null}><Notifications userId={viewer.user.id}/></Suspense>
              <UserMenu profile={viewer.profile} displayName={displayName} />
            </>
          ) : (
            <MotionLink className="nav-signin" href="/login">Sign in</MotionLink>
          )}

    </>;
}

export default function Navbar() {
  return <header className="site-header">
    <nav className="nav-wrap max-w-[1600px] w-full mx-auto px-4 lg:px-6" aria-label="Main navigation">
      <Link href="/" className="wordmark"><span className="brand-icon"><Aperture size={19} /></span>Loophole</Link>
      <GlobalSearch />
      <div className="nav-actions">
        <ComposeButton className="nav-post"><Plus size={16}/><span>Post System / AI Scan</span></ComposeButton>
        <Suspense fallback={<span className="avatar-placeholder" />}><Account /></Suspense>
      </div>
    </nav>
  </header>;
}
