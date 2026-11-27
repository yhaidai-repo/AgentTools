import { SkeletonHead, SkeletonPage, SkeletonPills, SkeletonTable } from "@powerloom/ui";

export default function Loading() {
  return (
    <SkeletonPage label="tasks">
      <SkeletonHead action />
      <SkeletonPills count={5} />
      <SkeletonTable rows={10} />
    </SkeletonPage>
  );
}
