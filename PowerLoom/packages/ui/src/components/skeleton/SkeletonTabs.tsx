const TAB_WIDTH = 110;

export function SkeletonTabs({ count = 3 }: { count?: number }) {
  return <span className="skeleton skeleton-tabs" style={{ width: count * TAB_WIDTH }} />;
}
