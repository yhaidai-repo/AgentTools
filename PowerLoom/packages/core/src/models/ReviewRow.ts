import type { ReviewListPullRequest } from "./ReviewListPullRequest";
import type { ReviewListReview } from "./ReviewListReview";
import type { ReviewState } from "./ReviewState";

// One review on the Reviews page: the pull request, PowerLoom's review of it, its comment counts and how far the PR moved on.
export interface ReviewRow {
  pr: ReviewListPullRequest;
  review: ReviewListReview;
  state: ReviewState;
  /** Unresolved = open + answered; blocking = the unresolved blocker and major comments, the ones that block merge approval. */
  comments: { open: number; answered: number; blocking: number; total: number };
  /** Pushes since the reviewed commit; 0 when it's the PR's latest; null when unknown (never reviewed, or counted from a newer commit). */
  newPushes: number | null;
  /** True when the PR's latest commit isn't the reviewed one. */
  hasNewCommits: boolean;
}
