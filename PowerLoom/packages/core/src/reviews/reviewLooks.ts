import type { ReviewListStatus } from "../models/ReviewListStatus";
import type { ReviewRow } from "../models/ReviewRow";

export function isReviewClosed(row: ReviewRow): boolean {
  return row.review.status === "closed";
}

export function unresolvedReviewComments(row: ReviewRow): number {
  return row.comments.open + row.comments.answered;
}

// Only unresolved blocker and major comments block merge approval; minor and nit ones still make the review need you.
export function blockingReviewComments(row: ReviewRow): number {
  return row.comments.blocking;
}

// A search matches a review by words of its PR's title, or by the PR's number or a linked PBI's ("37786", "PBI-37786", "#37786").
export function matchesReviewSearch(row: ReviewRow, search: string): boolean {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const title = row.pr.title.toLowerCase();
  const numbers = [row.pr.id, ...row.pr.workItemIds].map(String);

  return words.every((word) => title.includes(word) || numbers.includes(word.replace(/^(pbi-|pr-|#)/, "")));
}

export function matchesReviewStatus(row: ReviewRow, status: ReviewListStatus): boolean {
  return status === "all" || (isReviewClosed(row) ? "closed" : "active") === status;
}

// An active review needs you when it has comments to answer or the PR moved past the reviewed commit (nothing re-reviews
// on its own: user decision 2026-10-02).
export function reviewNeedsYou(row: ReviewRow): boolean {
  return !isReviewClosed(row) && (unresolvedReviewComments(row) > 0 || row.hasNewCommits);
}

export function countReviewStatuses(rows: ReviewRow[]): Record<ReviewListStatus, number> {
  const closed = rows.filter(isReviewClosed).length;

  return { active: rows.length - closed, closed, all: rows.length };
}

export function branchName(ref: string): string {
  return ref.replace(/^refs\/heads\//, "");
}
