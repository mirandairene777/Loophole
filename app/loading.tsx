export default function Loading() {
  return <div className="route-skeleton" role="status" aria-label="Loading page">
    <div className="skeleton-line" />
    {[1,2,3].map(n => <div key={n} className="panel">
      <div className="skeleton-line" /><div className="skeleton-line" /><div className="skeleton-line" />
    </div>)}
  </div>;
}
