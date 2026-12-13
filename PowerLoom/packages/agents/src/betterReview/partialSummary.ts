import type { ResultDraft } from "../result/models/ResultDraft";
import type { BetterReviewSummary } from "./models/BetterReviewSummary";

// The summary of a review that ended before write_review_summary saved one: the run's own last result says where it stopped,
// and the verdict is never ready.
export function partialSummaryOf(stopped: ResultDraft | null): BetterReviewSummary | null {
  if (!stopped) {
    return null;
  }

  return {
    verdict: "not_ready",
    assessment: stopped.body,
    status: "partial",
    goals: [],
    criteria: [],
    businessLogic: "Not assessed: the review ended before it saved its summary.",
    risks: [],
    notReviewed: [{ what: "The rest of the review", why: "The run ended before it was finished." }],
    nextReason: "The task's next run continues this review.",
  };
}
