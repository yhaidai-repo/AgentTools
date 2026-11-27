import { SkeletonHead, SkeletonPage, SkeletonPanels, SkeletonTabs } from "@powerloom/ui";

export default function Loading() {
  return (
    <SkeletonPage label="dashboard">
      <SkeletonHead />
      <SkeletonTabs count={3} />
      <SkeletonPanels count={1} height={120} />
      <SkeletonPanels count={3} height={160} />
    </SkeletonPage>
  );
}
