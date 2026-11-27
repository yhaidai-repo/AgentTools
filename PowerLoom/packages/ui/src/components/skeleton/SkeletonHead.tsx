export function SkeletonHead({ action = false }: { action?: boolean }) {
  return (
    <div className="page-head">
      <span className="skeleton skeleton-h1" />
      {action && <span className="skeleton skeleton-button page-action" />}
    </div>
  );
}
