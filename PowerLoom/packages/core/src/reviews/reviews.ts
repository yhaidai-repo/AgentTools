import type { UsageStore } from "@agenttools/usage";
import { agentRun, BLOCKING_SEVERITIES, codeReview, isBlockingSeverity, localItem, pullRequest, reviewComment, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, getTableColumns, inArray, sql, type SQL } from "drizzle-orm";
import type { ReviewDetail } from "../models/ReviewDetail";
import type { ReviewRow } from "../models/ReviewRow";
import type { RunRowWithoutInput } from "../models/RunRowWithoutInput";
import type { ReviewState } from "../models/ReviewState";
import { ITEM_ROW_COLUMNS, RUN_ROW_COLUMNS } from "../tasks/rowColumns";
import { loadFixableWorkItems } from "./linkedWorkItems";

const STATE_BY_TASK_STATUS: Record<string, ReviewState> = { open: "queued", "in-progress": "reviewing", done: "reviewed", blocked: "failed" };

const { descriptionMd: _description, ...LIST_PULL_REQUEST_COLUMNS } = getTableColumns(pullRequest);
const { summaryMd: _summary, details: _details, seenComments: _seenComments, ...LIST_REVIEW_COLUMNS } = getTableColumns(codeReview);

// Every review of the vault, latest activity first: its last review, else the PR's opening (user, 2026-12-03: the list read
// out of order beside the Reviewed column); the page filters them by status, so its pills can count each one.
export async function loadReviewRows(db: PowerLoomDb, vault: string): Promise<ReviewRow[]> {
  const rows = await db
    .select({ pr: LIST_PULL_REQUEST_COLUMNS, review: LIST_REVIEW_COLUMNS, ...countColumns(), taskStatus: latestTaskStatus() })
    .from(codeReview)
    .innerJoin(pullRequest, eq(pullRequest.id, codeReview.prId))
    .where(eq(pullRequest.vault, vault))
    .orderBy(sql`coalesce(${codeReview.reviewedAt}, ${pullRequest.adoCreatedAt}) desc nulls last`, desc(pullRequest.id));

  return rows.map(toReviewRow);
}

// A review of another vault is not found: every page shows only the vault picked at the top (user decision 2026-10-18).
export async function loadReviewDetail(db: PowerLoomDb, usage: UsageStore, prId: number, vault: string): Promise<ReviewDetail | null> {
  const [row] = await db
    .select({ pr: pullRequest, review: codeReview, ...countColumns(), taskStatus: latestTaskStatus() })
    .from(codeReview)
    .innerJoin(pullRequest, eq(pullRequest.id, codeReview.prId))
    .where(and(eq(codeReview.prId, prId), eq(pullRequest.vault, vault)));

  if (!row) {
    return null;
  }

  const [tasks, runs, allComments, linkedWorkItems] = await Promise.all([
    db.select(ITEM_ROW_COLUMNS).from(localItem).where(reviewTasksOf(prId)).orderBy(desc(localItem.createdAt)),
    db.select(RUN_ROW_COLUMNS).from(agentRun).where(inArray(agentRun.itemId, db.select({ id: localItem.id }).from(localItem).where(reviewTasksOf(prId)))).orderBy(desc(agentRun.id)),
    db.select().from(reviewComment).where(eq(reviewComment.prId, prId)).orderBy(reviewComment.filePath, reviewComment.startLine, reviewComment.id),
    loadFixableWorkItems(db, vault, prId),
  ]);

  // The detail's gate and its displayed comments use the same read; don't retain counts from the earlier row query.
  const unresolved = allComments.filter(comment => comment.status === "open" || comment.status === "answered");
  const counts = { open: allComments.filter(comment => comment.status === "open").length, answered: allComments.filter(comment => comment.status === "answered").length, blocking: unresolved.filter(comment => isBlockingSeverity(comment.severity)).length, total: allComments.filter(comment => comment.status !== "withdrawn").length };
  return { ...toReviewRow({ ...row, ...counts }), pr: row.pr, review: row.review, allComments, linkedWorkItems, tasks, runs: await withUsage(usage, runs) };
}

// Every run of the PR's review tasks, whichever review agent took them, with its tokens and cost once it ended (a run
// gets its usage record when it ends).
async function withUsage(usage: UsageStore, runs: RunRowWithoutInput[]): Promise<ReviewDetail["runs"]> {
  if (runs.length === 0) {
    return [];
  }

  const ids = new Set(runs.map((run) => String(run.id)));
  const from = new Date(Math.min(...runs.map((run) => run.startedAt.getTime())));
  const records = await usage.records({ from, runIds: [...ids] });
  const byRun = new Map(records.map((record) => [record.runId, record]));

  return runs.map((run) => ({ run, usage: byRun.get(String(run.id)) ?? null }));
}

function countColumns(): { open: SQL<number>; answered: SQL<number>; blocking: SQL<number>; total: SQL<number> } {
  return {
    open: sql<number>`(SELECT count(*)::int FROM review_comment c WHERE c.pr_id = ${pullRequest.id} AND c.status = 'open')`,
    answered: sql<number>`(SELECT count(*)::int FROM review_comment c WHERE c.pr_id = ${pullRequest.id} AND c.status = 'answered')`,
    blocking: sql<number>`(SELECT count(*)::int FROM review_comment c WHERE c.pr_id = ${pullRequest.id} AND c.status IN ('open', 'answered') AND c.severity IN (${sql.join(BLOCKING_SEVERITIES.map(severity => sql`${severity}`), sql`, `)}))`,
    total: sql<number>`(SELECT count(*)::int FROM review_comment c WHERE c.pr_id = ${pullRequest.id} AND c.status <> 'withdrawn')`,
  };
}

function latestTaskStatus(): SQL<string | null> {
  return sql<string | null>`(SELECT i.status FROM local_item i WHERE i.kind = 'review' AND (i.data->>'prId')::int = ${pullRequest.id} ORDER BY i.created_at DESC LIMIT 1)`;
}

export function reviewTasksOf(prId: number): SQL {
  return sql`${localItem.kind} = 'review' AND (${localItem.data}->>'prId')::int = ${prId}`;
}

// The pull request a review task reviews; null for any other item.
export function reviewTaskPrId(data: unknown): number | null {
  const prId = (data as { prId?: unknown } | null)?.prId;

  return typeof prId === "number" ? prId : null;
}

function toReviewRow(row: { pr: ReviewRow["pr"]; review: ReviewRow["review"]; open: number; answered: number; blocking: number; total: number; taskStatus: string | null }): ReviewRow {
  const { pr, review } = row;
  const hasNewCommits = review.reviewedCommit !== null && review.reviewedCommit !== pr.sourceCommit;

  return {
    pr,
    review,
    state: STATE_BY_TASK_STATUS[row.taskStatus ?? ""] ?? "not reviewed",
    comments: { open: row.open, answered: row.answered, blocking: row.blocking, total: row.total },
    newPushes: review.reviewedIteration === null ? null : Math.max(0, pr.iteration - review.reviewedIteration),
    hasNewCommits,
  };
}
