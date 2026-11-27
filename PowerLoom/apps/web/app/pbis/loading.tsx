import { SkeletonHead, SkeletonPage, SkeletonPills, SkeletonTable } from "@powerloom/ui";

export default function Loading() {
  return (
    <SkeletonPage label="backlog">
      <SkeletonHead action />
      <SkeletonPills count={5} line />
      <SkeletonTable rows={10} />
    </SkeletonPage>
  );
}
