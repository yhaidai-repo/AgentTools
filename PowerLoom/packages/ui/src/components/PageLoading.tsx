import { Loom } from "./Loom";

// Shown in place of a page while the server builds it, so a click answers at once. It appears after a short delay, so a quick page doesn't flash it.
export function PageLoading() {
  return (
    <div className="page-loading" role="status" aria-label="Loading">
      <Loom size={48} />
      <p>Loading…</p>
    </div>
  );
}
