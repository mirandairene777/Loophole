export default function ProfileLoading() {
  return <main role="status" aria-label="Loading profile" className="route-skeleton">
    <div className="panel overflow-hidden">
      <div className="h-24 rounded-xl bg-gradient-to-r from-emerald-950 via-zinc-900 to-emerald-950"/>
      <div className="-mt-10 ml-4 size-24 rounded-2xl border-4 border-zinc-900 bg-zinc-800"/>
      <div className="skeleton-line"/><div className="skeleton-line"/>
    </div>
    <div className="skeleton-line"/>
    <div className="panel"><div className="skeleton-line"/><div className="skeleton-line"/></div>
  </main>;
}
