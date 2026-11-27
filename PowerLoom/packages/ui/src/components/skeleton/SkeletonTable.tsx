export function SkeletonTable({ rows }: { rows: number }) {
  return (
    <div className="panel skeleton-table">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton-row">
          <span className="skeleton skeleton-cell-short" />
          <span className="skeleton skeleton-cell-long" />
          <span className="skeleton skeleton-cell-end" />
        </div>
      ))}
    </div>
  );
}
