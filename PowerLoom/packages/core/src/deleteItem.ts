// Every question and task may be deleted (a test, meeting or vault-review task and a task type of its own too); results
// are agent output, not work items, and a review task of a pull request goes with its review (review_delete), as the
// backend's ItemDeletion says. The soft delete itself is PowerLoom's.
const NOT_DELETABLE_KINDS = ["research-result", "test-report", "demonstration-result"];

// Whether the user may delete it now (the pages show the button only then).
export function isDeletableItem(item: { kind: string; status: string; data?: unknown }): boolean {
  return !NOT_DELETABLE_KINDS.includes(item.kind) && !isPullRequestReview(item) && item.status !== "in-progress" && item.status !== "deleted";
}

function isPullRequestReview(item: { kind: string; data?: unknown }): boolean {
  return item.kind === "review" && Number.isInteger((item.data as { prId?: unknown } | null)?.prId);
}
