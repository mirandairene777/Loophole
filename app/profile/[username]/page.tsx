import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, BookOpen, Bug, FolderGit2, Star } from "lucide-react";
import { getBuilder, getBuilderLoopholes, getBuilderStarredSystems, getBuilderSystems, getViewer } from "@/lib/data";
import { contributionWindow, getContributions } from "@/lib/profile-contributions";
import { getFollowCounts, isFollowing } from "@/lib/social";
import { profileUrl } from "@/lib/systems";
import ContributionGraph from "./ContributionGraph";
import { ProfileControls } from "./ProfileControls";
import ProfileSystems, { PinnedSystems } from "./ProfileSystems";

export default async function BuilderProfile({ params, searchParams }: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [{ username }, { tab }] = await Promise.all([params, searchParams]);
  const [builder, viewer] = await Promise.all([getBuilder(username), getViewer()]);
  if (!builder) notFound();

  const { profile } = builder;
  const viewerId = viewer?.user.id;
  const own = !builder.demo && viewerId === profile.id;
  const signedIn = Boolean(viewer);
  const active = tab === "systems" || tab === "loopholes" || tab === "starred" ? tab : "overview";
  const url = profileUrl(username);
  const { start, end } = contributionWindow();
  const systemsRequest = getBuilderSystems(builder, viewerId);
  const [systems, loopholes, starred, counts, following, contributions] = await Promise.all([
    systemsRequest,
    getBuilderLoopholes(builder),
    getBuilderStarredSystems(builder, viewerId),
    builder.demo ? { followers: 0, following: 0 } : getFollowCounts(profile.id),
    viewer?.profile && !own && !builder.demo ? isFollowing(viewer.profile.id, profile.id) : false,
    active === "overview" ? systemsRequest.then((systems) => getContributions(profile.id, systems, builder.demo, own, start, end)) : null,
  ]);
  const tabs = [
    { id: "overview", label: "Overview", icon: BookOpen, count: null },
    { id: "systems", label: "Systems", icon: FolderGit2, count: systems.length },
    { id: "loopholes", label: "Loopholes Caught", icon: Bug, count: loopholes.filter(({ is_verified }) => is_verified).length },
    { id: "starred", label: "Starred", icon: Star, count: starred.length },
  ] as const;

  return (
    <main className="builder-page">
      <div className="builder-subnav">
        <nav className="builder-tabs max-w-[1280px] mx-auto px-4 md:px-8" aria-label="Builder profile">
          {tabs.map(({ id, label, icon: Icon, count }) => (
            <Link key={id} href={id === "overview" ? url : url + "?tab=" + id}
              aria-current={active === id ? "page" : undefined} scroll={false}>
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
              {count !== null && (
                <span className="builder-tab-count" aria-label={id === "loopholes" ? `${count} verified` : undefined}>{count}</span>
              )}
            </Link>
          ))}
        </nav>
      </div>
      <div className="builder-layout max-w-[1280px] mx-auto px-4 md:px-8 pt-6">
        <ProfileControls key={profile.id} profile={profile} own={own} signedIn={signedIn}
          counts={counts} initialFollowing={following} demo={builder.demo} />
        <div className="builder-content flex-1 min-w-0">
          {active === "overview" && (
            <>
              <PinnedSystems systems={systems.filter(({ is_private }) => !is_private).slice(0, 6)} />
              {contributions && <ContributionGraph start={start} end={end} {...contributions} />}
            </>
          )}
          {active === "systems" && <ProfileSystems key="systems" systems={systems} own={own} signedIn={signedIn} />}
          {active === "starred" && <ProfileSystems key="starred" systems={starred} signedIn={signedIn} starred />}
          {active === "loopholes" && (
            <section aria-labelledby="builder-loopholes-heading">
              <div className="builder-section-heading">
                <Bug size={18} aria-hidden="true" />
                <h2 id="builder-loopholes-heading">Loopholes caught</h2>
              </div>
              {loopholes.length ? (
                <ul className="builder-loopholes">
                  {loopholes.map(({ id, category, content, is_verified, system }) => (
                    <li key={id}>
                      <div className="builder-system-title">
                        <h3><Link href={`/system/${system.id}#feedback-${id}`}>{system.title}</Link></h3>
                        <span className="chip">{category}</span>
                        {is_verified
                          ? <span className="chip collab"><BadgeCheck size={14} aria-hidden="true" /> +10 pts Verified</span>
                          : <span className="chip">Submitted</span>}
                      </div>
                      <p className="preserve">{content}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="builder-empty">No loopholes submitted yet.</p>}
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
