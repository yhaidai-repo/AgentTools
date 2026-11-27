export function SkeletonPanels({ count, height }: { count: number; height: number }) {
  return (
    <div className="skeleton-panels">
      {Array.from({ length: count }, (_, index) => <span key={index} className="skeleton" style={{ height }} />)}
    </div>
  );
}
