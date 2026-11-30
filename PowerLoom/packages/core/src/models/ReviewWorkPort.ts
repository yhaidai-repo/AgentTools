import type { AddedLocalReview } from "./AddedLocalReview";
import type { AddedReview } from "./AddedReview";
import type { NewLocalReview } from "./NewLocalReview";
import type { NewReview } from "./NewReview";
import type { ReviewFixTask } from "./ReviewFixTask";
import type { Outcome } from "./Outcome";
import type { QueuedReview } from "./QueuedReview";

// The review changes the web made through the API directly before stage 3 of the powerloom-mcp design.
export interface ReviewWorkPort {
  addReview(review: NewReview): Promise<Outcome<AddedReview>>;
  addLocalReview(review: NewLocalReview): Promise<Outcome<AddedLocalReview>>;
  // A review task for the PR's current commit (the API asks Azure DevOps for the head first); the task id, and what that check
  // said when the head moved or ADO couldn't be asked.
  queueReview(prId: number): Promise<Outcome<QueuedReview>>;
  // Closed in PowerLoom only (ADO isn't told); Rerun reopens it. The PR's title.
  closeReview(prId: number, reason: string | null): Promise<Outcome<string>>;
  // Queues the vault's pull request check (Azure DevOps).
  syncPullRequests(vault: string): Promise<Outcome<void>>;
  // Queues the vault's GitHub pull request check.
  syncGitHubPullRequests(vault: string): Promise<Outcome<void>>;
  // One fix task for the review's open comments, made by the API (one per review at a time); the task, or why none was made. `runId` is the run
  // of a flow's Coordinator, whose execution the task then belongs to as its worker task (review_fix; only for a review of its PBI or work branch).
  createReviewFixTask(vault: string, prId: number, runId?: number): Promise<Outcome<ReviewFixTask>>;
}
