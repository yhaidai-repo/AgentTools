import type { ApprovalMode, HandoffView } from "@powerloom/core";
import type { WorkSubject } from "../../work/models/WorkSubject";

// What the review outcome is decided from: the review hand-offs the task waits for, the latest plan (its version and the
// content hash of the PBI or task it was made from), that content hash now, and the run's approval mode (auto: no review
// is required).
export interface ReviewFacts {
  subject: WorkSubject;
  reviews: HandoffView[];
  plan: { version: number; contentHash: string | null } | null;
  contentHash: string;
  approval: ApprovalMode;
}
