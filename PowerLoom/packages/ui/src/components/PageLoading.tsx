import { SkeletonHead } from "./skeleton/SkeletonHead";
import { SkeletonPage } from "./skeleton/SkeletonPage";
import { SkeletonPanels } from "./skeleton/SkeletonPanels";

// Shown in place of a page while the server builds it, so a click answers at once. It appears after a short delay, so a quick page doesn't flash it.
export function PageLoading() {
  return (
    <SkeletonPage label="page">
      <SkeletonHead />
      <SkeletonPanels count={2} height={180} />
    </SkeletonPage>
  );
}
