// Shown in place of a page while the server builds it: the plain busy ring in the page area (user, 2026-11-29: the logo
// loader went by too fast to see). It appears only once the page has taken 400ms, so a quick page shows only the top bar.
export function PageLoading() {
  return (
    <div className="page-loading page-ring" role="status" aria-label="Loading">
      <span className="loading-ring" />
    </div>
  );
}
