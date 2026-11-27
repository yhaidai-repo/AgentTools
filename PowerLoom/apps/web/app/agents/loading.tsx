import { SkeletonHead, SkeletonPage, SkeletonTable, SkeletonTabs } from "@powerloom/ui";

export default function Loading() {
  return (
    <SkeletonPage label="agents">
      <SkeletonHead action />
      <SkeletonTabs count={4} />
      <SkeletonTable rows={8} />
    </SkeletonPage>
  );
}
