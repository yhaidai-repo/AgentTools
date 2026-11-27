import { SkeletonHead, SkeletonPage, SkeletonPills, SkeletonTable } from "@powerloom/ui";

export default function Loading() {
  return (
    <SkeletonPage label="reviews">
      <SkeletonHead action />
      <SkeletonPills count={3} line />
      <SkeletonTable rows={10} />
    </SkeletonPage>
  );
}
