import { OrbitMark } from "./OrbitMark";

// Shown in place of a page while the server builds it, so a click answers at once: the brand loader, centred (user decision 2026-11-28). A part
// of a page that reloads on its own shows a skeleton instead (SkeletonPanels). It appears after a short delay, so a quick page doesn't flash it.
export function PageLoading() {
  return (
    <div className="page-loading page-orbit" role="status">
      <OrbitMark />
      <span className="orbit-caption">Loading…</span>
    </div>
  );
}
