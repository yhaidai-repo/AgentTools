import type { ReviewRuleDetails } from "./ReviewRuleDetails";
import type { ReviewerNoteDetails } from "./ReviewerNoteDetails";

// What Better Review stores in code_review.details (version 1); the review page shows the mode, the rules it added, the
// replies it suggests to other reviewers and the research it asked for. The summary markdown carries the rest.
export interface BetterReviewDetails {
  version: number;
  agent: "better-review";
  commit: string;
  mode: { kind: "full"; reason: string } | { kind: "follow-up"; baseCommit: string };
  rules: ReviewRuleDetails[];
  /** The repo's code rules note, and the vault's global one (absent before global rules). */
  rulesPath: string;
  globalRulesPath?: string;
  rulesSaved: boolean;
  researchTaskIds: string[];
  reviewerNotes?: ReviewerNoteDetails[];
  /** Thread id → the newest ADO comment id the review saw in it (absent before reviewer comments were tracked). */
  threadsSeen?: Record<string, number>;
}
