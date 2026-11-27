const PILL_WIDTHS = [88, 104, 96, 120];

export function SkeletonPills({ count, line = false }: { count: number; line?: boolean }) {
  return (
    <div className="backlog-bar">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className="skeleton skeleton-pill" style={{ width: PILL_WIDTHS[index % PILL_WIDTHS.length] }} />
      ))}
      {line && <span className="skeleton skeleton-line" />}
    </div>
  );
}
