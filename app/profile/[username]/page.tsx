import { notFound } from "next/navigation";
import { getBuilder, getBuilderReviews, getBuilderStarredSystems, getBuilderSystems, getViewer } from "@/lib/data";
import { contributionWindow, getContributions } from "@/lib/profile-contributions";
import { getFollowCounts, isFollowing } from "@/lib/social";
import { isLoophole } from "@/lib/systems";
import ContributionGraph from "./ContributionGraph";
import ProfileWorkbench from "./ProfileWorkbench";
import "./profile.css";

export default async function BuilderProfile({ params, searchParams }: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { start, end } = contributionWindow();
  const builder = params.then(async ({username}) => {
    const found = await getBuilder(username);
    if (!found) notFound();
    return found;
  });
  const viewer = getViewer();
  const access = builder.then(async member => {
    const visitor = await viewer;
    const viewerId = visitor?.user.id;
    return { member, viewerId, own: !member.demo && viewerId === member.profile.id };
  });

  const [member, {viewerId,own}, systems, reviews, starred, counts, following, activity, {tab}] = await Promise.all([
    builder, access,
    access.then(({member,viewerId})=>getBuilderSystems(member,viewerId)),
    builder.then(getBuilderReviews),
    access.then(({member,viewerId})=>getBuilderStarredSystems(member,viewerId)),
    builder.then(({profile,demo})=>demo ? {followers:0,following:0} : getFollowCounts(profile.id)),
    access.then(({member,viewerId,own})=>viewerId && !own && !member.demo ? isFollowing(viewerId,member.profile.id) : false),
    access.then(({member,own})=>getContributions(member.profile.id,member.demo,own,start,end)),
    searchParams,
  ]);
  for (const system of systems) {
    const day = system.created_at.slice(0,10);
    activity.counts[day] = (activity.counts[day] ?? 0) + 1;
  }
  const loopholes = reviews.filter(r => isLoophole(r.category) && !r.content.startsWith("[reply:"));
  const recent = [
    ...systems.map(s=>({date:s.created_at,title:s.title,href:"/system/"+s.id,action:"Launched"})),
    ...reviews.map(r=>({date:r.created_at,title:r.system.title,href:"/system/"+r.system.id+"#feedback-"+r.id,
      action:r.is_verified && isLoophole(r.category) ? "Caught a loophole in" : "Reviewed"})),
  ].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,8);
  return <ProfileWorkbench key={member.profile.id} profile={member.profile} demo={member.demo} own={own}
    canonical={member.canonical ?? member.profile.username!} signedIn={Boolean(viewerId)} counts={counts}
    initialFollowing={following} initialTab={typeof tab === "string" ? tab : "overview"}
    systems={systems} starredSystems={starred} loopholesCaught={loopholes} recent={recent}>
    <ContributionGraph start={start} end={end} {...activity}/>
  </ProfileWorkbench>;
}
