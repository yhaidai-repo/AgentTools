import type { ReviewRun } from "../../review/models/ReviewRun";
import type { CheckReport } from "../../reviewChecks/models/CheckReport";
import type { BetterReviewContext } from "./BetterReviewContext";
import type { BetterReviewDraft } from "./BetterReviewDraft";
import type { ReviewMode } from "./ReviewMode";

// One Better Review run's state: the review run's, with its own context, draft and mode.
export interface BetterReviewRun extends ReviewRun {
  context: BetterReviewContext | null;
  draft: BetterReviewDraft;
  mode: ReviewMode;
  /** Follow-up: the PR's full patch per changed file, for get_pr_diff(full: true). */
  fullPatches: Map<string, string>;
  /** What the compiler and analyzer checks found the PR adds; null when this run ran none (not granted, or no code changed). */
  checks: CheckReport | null;
  /** The head differs from the commit the last review saw (see ScopeChoice). */
  codeChanged: boolean;
  /** Queued by the PR sync for other reviewers' new comments: the threads that have them. */
  triggerThreads: number[] | null;
}
