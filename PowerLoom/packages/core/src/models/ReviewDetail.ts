import type { codeReview, pullRequest, reviewComment } from "@powerloom/db";
import type { UsageRecord } from "@agenttools/usage";
import type { ItemRowWithoutBody } from "./ItemRowWithoutBody";
import type { LinkedWorkItem } from "./LinkedWorkItem";
import type { ReviewRow } from "./ReviewRow";
import type { RunRowWithoutInput } from "./RunRowWithoutInput";

// The review page: the row's facts plus every comment, the work items the comments link that are still to fix, the review tasks and their runs (newest first, with usage once
// a run ended).
export interface ReviewDetail extends ReviewRow {
  pr: typeof pullRequest.$inferSelect;
  review: typeof codeReview.$inferSelect;
  allComments: (typeof reviewComment.$inferSelect)[];
  linkedWorkItems: LinkedWorkItem[];
  tasks: ItemRowWithoutBody[];
  runs: { run: RunRowWithoutInput; usage: UsageRecord | null }[];
}
