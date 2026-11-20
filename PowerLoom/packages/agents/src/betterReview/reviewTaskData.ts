import type { ReviewTaskData } from "@powerloom/core";
import { localItem, pullRequest, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import { RUNNER_ORIGIN } from "../review/localRepoHead";

type ItemRow = typeof localItem.$inferSelect;

export type StoredReviewTaskData = ReviewTaskData & { full?: boolean };

export function namesPullRequest(task: ItemRow): boolean {
  return Number.isInteger((task.data as Partial<ReviewTaskData> | null)?.prId);
}

// Whether the pull request the task names is a runner review (a branch only PowerLoom has); a pull request PowerLoom doesn't have is no runner review.
export async function isRunnerReview(db: PowerLoomDb, task: ItemRow): Promise<boolean> {
  const [row] = await db.select({ origin: pullRequest.origin }).from(pullRequest).where(eq(pullRequest.id, (task.data as ReviewTaskData).prId));

  return row?.origin === RUNNER_ORIGIN;
}

// The task's subject: the row the run was started with, or, for a review that named its branch review during this start (startBranchReview), the stored row.
export async function reviewTaskDataOf(db: PowerLoomDb, task: ItemRow): Promise<StoredReviewTaskData> {
  if (namesPullRequest(task)) {
    return task.data as StoredReviewTaskData;
  }

  const [stored] = await db.select({ data: localItem.data }).from(localItem).where(eq(localItem.id, task.id));

  return stored.data as StoredReviewTaskData;
}
