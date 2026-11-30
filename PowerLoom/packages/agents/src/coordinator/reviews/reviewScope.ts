import { pullRequest, reviewComment, type PowerLoomDb } from "@powerloom/db";
import { and, count, eq, inArray, sql, type AnyColumn, type SQL } from "drizzle-orm";
import type { ExecutionReview } from "./models/ExecutionReview";
import type { ReviewScopeTask } from "./models/ReviewScopeTask";

// The reviews of a flow execution are the ones of its PBI: the pull requests that link the PBI, and the one on the PBI's work branch (user
// decision 2026-11-30). A Coordinator's review tools and its <execution-flow> read only these; PowerLoom's API checks the same for review_fix
// (ReviewFixRunScope).
const TO_FIX = ["open", "answered"] as const;

// A branch without its refs/heads/ prefix, as ReviewFixNote.BranchName and core's branchName read it: only the prefix, never the same words inside a name.
function branchNameOf(column: SQL | AnyColumn): SQL {
  return sql`regexp_replace(${column}, '^refs/heads/', '')`;
}

export function reviewScopeOf(task: ReviewScopeTask): SQL {
  if (task.pbiId === null) {
    return sql`false`;
  }

  const linksPbi = sql`${pullRequest.workItemIds} @> jsonb_build_array(${task.pbiId}::int)`;
  const isOnWorkBranch = sql`${branchNameOf(pullRequest.sourceRef)} = (select ${branchNameOf(sql`work_branch`)} from work_item where ado_id = ${task.pbiId})`;

  return and(eq(pullRequest.vault, task.vault), sql`(${linksPbi} or ${isOnWorkBranch})`)!;
}

/** Whether the pull request is a review of the task's PBI or work branch. */
export async function isReviewInScope(db: PowerLoomDb, task: ReviewScopeTask, prId: number): Promise<boolean> {
  const [found] = await db.select({ id: pullRequest.id }).from(pullRequest).where(and(eq(pullRequest.id, prId), reviewScopeOf(task)));

  return found !== undefined;
}

/** The pull request a review comment belongs to; null for a comment that doesn't exist. */
export async function prOfComment(db: PowerLoomDb, commentId: string): Promise<number | null> {
  const [found] = await db.select({ prId: reviewComment.prId }).from(reviewComment).where(eq(reviewComment.id, commentId));

  return found?.prId ?? null;
}

/** The reviews in scope with their comments still to fix counted by severity: one query, whatever the number of reviews. */
export async function reviewsOfExecution(db: PowerLoomDb, task: ReviewScopeTask): Promise<ExecutionReview[]> {
  const rows = await db
    .select({ prId: pullRequest.id, title: pullRequest.title, severity: reviewComment.severity, open: count(reviewComment.id) })
    .from(pullRequest)
    .leftJoin(reviewComment, and(eq(reviewComment.prId, pullRequest.id), inArray(reviewComment.status, [...TO_FIX])))
    .where(reviewScopeOf(task))
    .groupBy(pullRequest.id, pullRequest.title, reviewComment.severity)
    .orderBy(pullRequest.id);

  return reviewsOf(rows);
}

// One row per review and severity (a review without open comments has one with no severity): the rows of a review make its counts.
function reviewsOf(rows: { prId: number; title: string; severity: string | null; open: number }[]): ExecutionReview[] {
  const reviews = new Map<number, ExecutionReview>(rows.map((row) => [row.prId, { prId: row.prId, title: row.title, openComments: {} }]));

  rows.filter((row) => row.severity !== null).forEach((row) => {
    reviews.get(row.prId)!.openComments[row.severity!] = Number(row.open);
  });

  return [...reviews.values()];
}
